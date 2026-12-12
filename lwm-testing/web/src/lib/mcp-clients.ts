import claudeLogo from "@/assets/mcp-clients/claude.png";
import antigravityLogo from "@/assets/mcp-clients/antigravity.png";
import cursorLogo from "@/assets/mcp-clients/cursor.png";
import copilotLogo from "@/assets/mcp-clients/copilot.png";

export const MCP_SERVER_NAME = "lwm-testing";
export const PLACEHOLDER_URL = "https://your-mcp-host.example.com/mcp";
export const PLACEHOLDER_KEY = "YOUR_API_KEY";

export interface IMcpClient {
  id: string;
  name: string;
  logo: string;
  /** What the snippet is: a terminal command or a config file. */
  kind: "command" | "file";
  /** Where to run or paste it. */
  where: string;
  /** Short extra step, if any. */
  note?: string;
  snippet: (url: string, key: string) => string;
}

function json(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

function bearer(key: string): { Authorization: string } {
  return { Authorization: `Bearer ${key}` };
}

export const MCP_CLIENTS: IMcpClient[] = [
  {
    id: "claude",
    name: "Claude Code",
    logo: claudeLogo,
    kind: "command",
    where: "Run in your terminal",
    note: "Then run /mcp inside Claude Code to check it is connected.",
    snippet: (url, key) =>
      `claude mcp add --transport http ${MCP_SERVER_NAME} ${url} --header "Authorization: Bearer ${key}"`,
  },
  {
    id: "cursor",
    name: "Cursor",
    logo: cursorLogo,
    kind: "file",
    where: "Paste into ~/.cursor/mcp.json (or .cursor/mcp.json in a project)",
    note: "Open Cursor Settings → MCP to see it turn green.",
    snippet: (url, key) =>
      json({ mcpServers: { [MCP_SERVER_NAME]: { url, headers: bearer(key) } } }),
  },
  {
    id: "copilot",
    name: "GitHub Copilot",
    logo: copilotLogo,
    kind: "file",
    where: "Paste into .vscode/mcp.json in VS Code",
    note: "Click Start above the server in the file, then use Copilot Chat in Agent mode.",
    snippet: (url, key) =>
      json({ servers: { [MCP_SERVER_NAME]: { type: "http", url, headers: bearer(key) } } }),
  },
  {
    id: "antigravity",
    name: "Antigravity",
    logo: antigravityLogo,
    kind: "file",
    where: "Agent panel → ⋯ → MCP Servers → Manage → View raw config",
    note: "Add it inside the existing mcpServers object, then refresh the list.",
    snippet: (url, key) =>
      json({ mcpServers: { [MCP_SERVER_NAME]: { serverUrl: url, headers: bearer(key) } } }),
  },
];
