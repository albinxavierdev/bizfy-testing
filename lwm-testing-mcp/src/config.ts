import { z } from "zod";

export const MCP_SCOPES = [
  "modules:read",
  "modules:write",
  "modules:delete",
  "cases:read",
  "cases:write",
  "cases:delete",
  "runs:read",
  "runs:start",
  "runs:stop",
  "issues:read",
  "issues:write",
  "issues:resolve",
] as const;

export type TMcpScope = (typeof MCP_SCOPES)[number];

const configSchema = z.object({
  port: z.coerce.number().int().min(1).max(65535).default(7402),
  lwmTestingApiUrl: z.string().url(),
});

export interface IConfig {
  port: number;
  lwmTestingApiUrl: string;
}

export function loadConfig(): IConfig {
  const result = configSchema.safeParse({
    port: process.env.PORT,
    lwmTestingApiUrl: process.env.LWM_TESTING_API_URL,
  });
  if (!result.success) {
    const names = result.error.issues.map((issue) => issue.path.join(".")).join(", ");
    throw new Error(`Missing or invalid environment values: ${names}`);
  }
  return {
    port: result.data.port,
    lwmTestingApiUrl: result.data.lwmTestingApiUrl,
  };
}
