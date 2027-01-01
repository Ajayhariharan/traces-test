import { normalizeDob } from "./registration-sheet.mjs";
import { limited, resolveRegistration } from "./login-source.mjs";
import { importBatch, prepareRegistrations, importMissingParticipant, participantClient } from "./registration-sync.mjs";

const invalid = { status: 401, body: { error: "Invalid email, Participant ID or date of birth. Please check your details and try again." } };
const unavailable = { status: 503, body: { error: "Unable to log in at the moment. Please try again shortly." } };

export async function loginParticipant(input, env, ip) {
  if (ip && limited(ip)) return { status: 429, body: { error: "Too many attempts. Please wait a minute and try again." } };
  const raw = input.participantId;
  const date = input.dob ?? input.secret;
  if (typeof raw !== "string" || typeof date !== "string" || raw.length > 300 || date.length > 20) return invalid;
  const dob = normalizeDob(date);
  const name = raw.trim();
  const email = name.includes("@");
  if (!name || !dob) return invalid;
  if (email && (name.length > 254 || !/^[^\s@,;<>\x00-\x1f]+@[^\s@,;<>\x00-\x1f.]+(?:\.[^\s@,;<>\x00-\x1f.]+)+$/.test(name))) return invalid;
  let participantId = name.toUpperCase();
  if (!email && ip && !/^T[BGUX]\d{5}$/.test(participantId)) return invalid;
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  const protectedMode = env.VITE_ENABLE_BACKEND_SECURITY === "true";
  const key = protectedMode ? env.VITE_SUPABASE_ANON_KEY : env.SUPABASE_SERVICE_ROLE_KEY || env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) return unavailable;

  try {
    let row, token, registration;
    if (email) {
      registration = await resolveRegistration(name.toLowerCase(), dob, env);
      if (!registration) return invalid;
      if (registration.ambiguous) return { status: 409, body: { error: "Please use your Participant ID or contact the organizers." } };
      participantId = registration.participantId;
    }
    if (protectedMode) {
      const endpoint = env.VITE_TRACES_API_URL || `${url}/functions/v1/traces-api`;
      const authenticate = () => fetch(endpoint, {
        method: "POST", signal: AbortSignal.timeout(10000),
        headers: { "Content-Type": "application/json", apikey: key, Authorization: `Bearer ${key}` },
        body: JSON.stringify({ action: "participant_login", participantId, dob }),
      });
      let response = await authenticate();
      if (response.status === 401 && env.TRACES_TEST_SCRIPT_URL) {
        const failure = await response.json();
        if (failure.ok !== false) return unavailable;
        registration ??= await resolveRegistration(participantId, dob, env);
        if (!registration) return invalid;
        if (registration.ambiguous || !env.TRACES_IMPORT_TOKEN) return unavailable;
        const rows = prepareRegistrations([registration]);
        if (rows.length !== 1) return unavailable;
        await importBatch(env, rows);
        response = await authenticate();
        if (!response.ok) return unavailable;
      } else if (response.status === 401 && env.TRACES_IMPORT_TOKEN && !env.useTestAliases) {
        if (await importMissingParticipant(null, env, participantId, dob)) response = await authenticate();
      } else if (response.status === 401 && env.SUPABASE_SERVICE_ROLE_KEY) {
        const db = participantClient(env);
        const { data, error } = await db.from("participants").select("participant_id").eq("participant_id", participantId).maybeSingle();
        if (error) return unavailable;
        if (!data && await importMissingParticipant(db, env, participantId, dob)) response = await authenticate();
      }
      if (response.status === 401) return (await response.json()).ok === false ? invalid : unavailable;
      if (response.status === 429) return { status: 429, body: { error: "Too many attempts." } };
      if (!response.ok) return unavailable;
      const result = await response.json();
      if (!result.ok || !result.token) return unavailable;
      row = result.participant;
      token = result.token;
    } else {
      const db = participantClient(env);
      const read = () => db.from("participants")
        .select("participant_id,dob,full_name,gender,college_name,department,year_of_study,mobile,sheet_event_titles,selected_events,is_locked,team_name,team_members,accommodation_required,payment_status")
        .eq("participant_id", participantId)
        .maybeSingle();
      let result = await read();
      if (result.error) return unavailable;
      if (!result.data && await importMissingParticipant(db, env, participantId, dob)) {
        // Only the persisted row can establish a session, including concurrent signups.
        result = await read();
        if (result.error) return unavailable;
      }
      row = result.data;
    }
    if (!row || row.participant_id !== participantId || (!protectedMode && normalizeDob(row.dob) !== dob)) return invalid;
    const participant = {
      participantId,
      fullName: row.full_name,
      email: row.email || undefined,
      gender: row.gender || undefined,
      collegeName: row.college_name || "Participating College",
      department: row.department || "",
      yearOfStudy: row.year_of_study || "",
      maskedMobile: row.mobile || "Not provided",
      eventTitles: row.sheet_event_titles ?? [],
      selectedEvents: row.selected_events ?? [],
      isLocked: Boolean(row.is_locked),
      teamName: row.team_name || undefined,
      teamMembers: row.team_members ?? [],
      accommodationRequired: row.accommodation_required || "",
      paymentStatus: row.payment_status || "",
    };
    return { status: 200, body: { authenticated: true, participant, token } };
  } catch {
    return unavailable;
  }
}
