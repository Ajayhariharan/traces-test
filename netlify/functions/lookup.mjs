import { loginParticipant } from "../participant-login.mjs";

export async function handler(event) {
  const headers = { "Content-Type": "application/json", "Cache-Control": "no-store" };
  const json = (statusCode, data) => ({ statusCode, headers, body: JSON.stringify(data) });
  if (event.httpMethod !== "POST") return json(405, {error:"POST required"});
  let data;
  try { data = JSON.parse(event.body || "{}"); }
  catch { return json(400, {error:"Invalid input"}); }
  if (data?.action !== "participant_login") return json(403, {error:"Sheet access disabled on test site"});
  const result = await loginParticipant(data, {
    VITE_ENABLE_BACKEND_SECURITY: "true",
    VITE_SUPABASE_URL: "https://lhxrfssvmcjvoequadng.supabase.co",
    VITE_SUPABASE_ANON_KEY: process.env.VITE_SUPABASE_ANON_KEY,
  });
  return json(result.status, result.body);
}
