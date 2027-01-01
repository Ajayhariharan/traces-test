import { testConfig } from "../login-source.mjs";
import { loginParticipant } from "../participant-login.mjs";

export async function handler(event) {
  const headers = { "Content-Type": "application/json", "Cache-Control": "no-store" };
  const json = (statusCode, data) => ({ statusCode, headers, body: JSON.stringify(data) });
  if (event.httpMethod !== "POST") return json(405, {error:"POST required"});
  let data;
  try { data = JSON.parse(event.body || "{}"); }
  catch { return json(400, {error:"Invalid input"}); }
  if (data?.action !== "participant_login") return json(403, {error:"Sheet access disabled on test site"});
  const result = await loginParticipant(data, testConfig(process.env), event.headers?.["x-nf-client-connection-ip"] || "unknown");
  return json(result.status, result.body);
}
