import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { z } from "zod";

/** Read once at start; a server set up wrong does not start. Values come from the environment or .env. */

const ROOT = join(__dirname, "..");

function readDotEnv(): Record<string, string> {
  try {
    const values: Record<string, string> = {};
    for (const line of readFileSync(join(ROOT, ".env"), "utf8").split("\n")) {
      const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
      if (match) {
        values[match[1]] = match[2].replace(/^["']|["']$/g, "");
      }
    }
    return values;
  } catch {
    return {};
  }
}

const configSchema = z.object({
  PORT: z.coerce.number().int().default(7400),
  HOST: z.string().default("127.0.0.1"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required (see .env.example)"),
  ADMIN_EMAIL: z.string().email().optional(),
  ADMIN_PASSWORD: z.string().min(10).optional(),
  SECRETS_KEY: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),
  MCP_SERVER_URL: z.union([z.literal(""), z.url()]).optional(),
  DATA_DIR: z.string().default(join(ROOT, "data")),
});

export interface IConfig {
  port: number;
  /** Bind address. 127.0.0.1 locally; set HOST=0.0.0.0 in a container. */
  host: string;
  databaseUrl: string;
  adminEmail: string | undefined;
  adminPassword: string | undefined;
  /** Base64 key for stored passwords; when absent, one is made in the data folder. */
  secretsKey: string | undefined;
  /** Server-only key for test-case drafting. Never returned by an API or run. */
  openAiApiKey: string | undefined;
  mcpServerUrl: string | undefined;
  webDist: string;
  projectRoot: string;
  /** Where runs write their folders and the shared login sessions. */
  dataDir: string;
  /** The QA_* variables (the test accounts): handed to a run, never to a client. */
  qaVariables: Record<string, string>;
}

export function loadConfig(): IConfig {
  const combined: Record<string, string | undefined> = { ...readDotEnv(), ...process.env };
  const parsed = configSchema.safeParse(combined);
  if (!parsed.success) {
    const problems = parsed.error.issues.map(
      (issue) => `${issue.path.join(".")}: ${issue.message}`,
    );
    throw new Error(`Invalid configuration:\n  ${problems.join("\n  ")}`);
  }
  return {
    port: parsed.data.PORT,
    host: parsed.data.HOST,
    databaseUrl: parsed.data.DATABASE_URL,
    adminEmail: parsed.data.ADMIN_EMAIL,
    adminPassword: parsed.data.ADMIN_PASSWORD,
    secretsKey: parsed.data.SECRETS_KEY,
    openAiApiKey: parsed.data.OPENAI_API_KEY,
    mcpServerUrl: parsed.data.MCP_SERVER_URL || undefined,
    webDist: join(ROOT, "web", "dist"),
    projectRoot: ROOT,
    dataDir: resolve(parsed.data.DATA_DIR),
    qaVariables: Object.fromEntries(
      Object.entries(combined).flatMap(([key, value]) =>
        key.startsWith("QA_") && value ? [[key, value]] : [],
      ),
    ),
  };
}
