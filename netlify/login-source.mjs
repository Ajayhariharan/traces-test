import { parseRows } from "./registration-sheet.mjs";

const attempts = new Map();
export function limited(ip, now = Date.now()) {
  const entry = attempts.get(ip);
  if (entry && now < entry.until) return ++entry.count > 15;
  if (attempts.size >= 10000) {
    for (const [key, value] of attempts) if (value.until <= now) attempts.delete(key);
    if (attempts.size >= 10000) return true;
  }
  attempts.set(ip, { count: 1, until: now + 60000 });
  return false;
}

export const testUrl = "https://lhxrfssvmcjvoequadng.supabase.co";
export function testConfig(env) {
  return {
    VITE_ENABLE_BACKEND_SECURITY: "true",
    VITE_SUPABASE_URL: testUrl,
    VITE_SUPABASE_ANON_KEY: env.VITE_SUPABASE_ANON_KEY,
    TRACES_TEST_SCRIPT_URL: env.TRACES_TEST_SCRIPT_URL,
    TRACES_TEST_SCRIPT_SECRET: env.TRACES_TEST_SCRIPT_SECRET,
    TRACES_IMPORT_TOKEN: env.TRACES_IMPORT_TOKEN,
    useTestAliases: !env.TRACES_TEST_SCRIPT_URL && !env.TRACES_TEST_SCRIPT_SECRET,
  };
}

export async function resolveRegistration(identifier, dob, env) {
  if (env.useTestAliases && env.VITE_SUPABASE_URL === testUrl && !env.SUPABASE_URL) {
    // Synthetic test database only. The protected API still authenticates the DOB.
    const match = /^(tx9\d{4})@(?:example\.org|student\.example\.edu|gmail\.com)$/.exec(identifier);
    return match ? { participantId: match[1].toUpperCase() } : null;
  }
  const url = env.TRACES_TEST_SCRIPT_URL;
  const secret = env.TRACES_TEST_SCRIPT_SECRET;
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url) || !secret || secret.length < 32)
    throw Error("Invalid registration configuration");
  const response = await fetch(url, {
    method: "POST", signal: AbortSignal.timeout(12000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identifier, dob, secret }),
  });
  if (!response.ok) throw Error("Registration unavailable");
  const result = await response.json();
  if (result.status === "invalid") return null;
  if (result.status === "ambiguous") return { ambiguous: true };
  if (result.status !== "verified") throw Error("Registration pending");
  const [record] = parseRows([result.headers, result.row]);
  if (!record || !/^T[BGU]\d{5}$/.test(record.participantId) || record.dob !== dob ||
      (!identifier.includes("@") && record.participantId !== identifier)) throw Error("Invalid registration");
  return record;
}
