import { testConfig } from "./netlify/login-source.mjs";
import { loadEnv, type Plugin } from "vite";
import { loginParticipant } from "./netlify/participant-login.mjs";

export function tracesSheetsApiPlugin(): Plugin {
  return {
    name: "test-participant-login",
    configureServer(server) {
      const env = loadEnv(server.config.mode, server.config.root, ["VITE_", "TRACES_"]);
      server.middlewares.use("/api/lookup", async (req, res) => {
        res.setHeader("Content-Type", "application/json");
        try {
          let raw = "";
          for await (const chunk of req) raw += chunk;
          const data = JSON.parse(raw);
          if (req.method !== "POST" || data.action !== "participant_login") {
            res.statusCode = 403;
            res.end(JSON.stringify({error:"Test site only"}));
            return;
          }
          const result = await loginParticipant(data, testConfig(env), req.socket.remoteAddress || "local");
          res.statusCode = result.status;
          res.end(JSON.stringify(result.body));
        } catch {
          res.statusCode = 400;
          res.end(JSON.stringify({error:"Invalid test login request"}));
        }
      });
    },
  };
}
