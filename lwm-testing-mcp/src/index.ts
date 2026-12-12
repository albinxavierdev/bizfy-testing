import { FastMCP } from "@prefecthq/fastmcp-ts/server";
import { z } from "zod";
import { loadConfig, MCP_SCOPES } from "./config.js";
import { LwmTestingClient } from "./client/lwm-testing.js";
import { addModuleTools } from "./tools/modules.js";
import { addTestCaseTools } from "./tools/test-cases.js";
import { addRunTools } from "./tools/runs.js";
import { addIssueTools } from "./tools/issues.js";

const config = loadConfig();
const identitySchema = z.object({
  token: z.object({
    id: z.string().uuid(),
    name: z.string(),
    userId: z.string().uuid(),
    userName: z.string(),
    role: z.enum(["admin", "user"]),
    scopes: z.array(z.enum(MCP_SCOPES)),
  }),
});

const server = new FastMCP({
  name: "lwm-testing-mcp",
  version: "1.0.0",
  auth: {
    async verify(token) {
      const response = await fetch(`${config.lwmTestingApiUrl}/machine-tokens/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) {
        throw new Error("Invalid or revoked lwm-testing API key.");
      }
      const identity = identitySchema.parse(await response.json());
      return {
        token,
        clientId: identity.token.id,
        scopes: identity.token.scopes,
        claims: {
          userId: identity.token.userId,
          userName: identity.token.userName,
          role: identity.token.role,
          keyName: identity.token.name,
        },
      };
    },
  },
});

const client = new LwmTestingClient(config.lwmTestingApiUrl, () => {
  const auth = server.getContext().auth;
  if (!auth) {
    throw new Error("Authentication is required for lwm-testing MCP tools.");
  }
  return {
    machineToken: auth.token,
    scopes: z.array(z.enum(MCP_SCOPES)).parse(auth.scopes),
  };
});
addModuleTools(server, client);
addTestCaseTools(server, client);
addRunTools(server, client);
addIssueTools(server, client);

await server.run({
  transport: "http",
  port: config.port,
  host: "0.0.0.0",
  path: "/mcp",
  stateless: true,
  health: { enabled: true, path: "/health", status: 200, body: "ok" },
});

console.log(`lwm-testing-mcp listening on http://0.0.0.0:${config.port}/mcp`);
