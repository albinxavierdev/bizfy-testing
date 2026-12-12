import { z } from "zod";
import type { FastMCP } from "@prefecthq/fastmcp-ts/server";
import { LwmTestingClient } from "../client/lwm-testing.js";

const moduleSchema = z.object({
  id: z.string(), slug: z.string(), name: z.string(), description: z.string(),
  baseUrl: z.string(), hasLogin: z.boolean(), loginEmail: z.string().nullable(),
  loginPath: z.string(), loginSubmit: z.string(), loginDone: z.string(),
  canManage: z.boolean(), caseCount: z.number(), ownerId: z.string().nullable(),
}).passthrough();
const modulesAnswerSchema = z.object({ modules: z.array(moduleSchema) });
const moduleAnswerSchema = z.object({ module: moduleSchema });
const okAnswerSchema = z.object({ ok: z.literal(true) });

const moduleSettingsSchema = z.object({
  name: z.string().min(1).max(80), description: z.string().max(300).default(""),
  baseUrl: z.string().default(""), loginEmail: z.string().default(""),
  loginPassword: z.string().max(200).default(""), loginPath: z.string().default("/login"),
  loginSubmit: z.string().min(1).default("Sign in"), loginDone: z.string().default("/dashboard"),
  device: z.string().nullable().default(null),
  expectTimeoutSeconds: z.number().int().min(1).max(120).nullable().default(null),
  waitNetworkIdle: z.boolean().default(false),
});

export function addModuleTools(server: FastMCP, client: LwmTestingClient): void {
  server.tool({ name: "list_modules", description: "List modules in lwm-testing.", input: z.object({}) }, async () =>
    JSON.stringify(modulesAnswerSchema.parse(await client.get<unknown>("/modules", "modules:read")), null, 2));

  server.tool({
    name: "inspect_page",
    description: "Open a page of the module in a real browser (signed in as the module's test account) and return its accessibility tree: the real roles and names to use as test targets (e.g. a Status filter may be a combobox, not a button). Takes 10-40 s. path starts with /, like /inbox.",
    input: z.object({ moduleId: z.string().uuid(), path: z.string().startsWith("/").default("/") }),
  }, async ({ moduleId, path }) =>
    JSON.stringify(z.object({ url: z.string(), title: z.string(), snapshot: z.string(), truncated: z.boolean() }).parse(await client.get<unknown>(`/modules/${moduleId}/snapshot?path=${encodeURIComponent(path)}`, "modules:read")), null, 2));

  server.tool({
    name: "get_module",
    description: "Get one module, with who may write and the guidance for writing its tests. Start here when writing a test: then list_test_cases, get_yaml_reference, inspect_page.",
    input: z.object({ id: z.string().uuid() }),
  }, async ({ id }) => {
    const { module } = moduleAnswerSchema.parse(await client.get<unknown>(`/modules/${id}`, "modules:read"));
    const expectSeconds = typeof module.expectTimeoutSeconds === "number" ? module.expectTimeoutSeconds : 15;
    const who = {
      owner: module.ownerName,
      moduleSettings: module.canManage ? "You may change or delete this module (you created it, or you are an admin)." : `Only its creator (${module.ownerName}) or an admin may change or delete the module itself. canManage: false means exactly this.`,
      testCases: "Any member may add a test case to this module, edit or delete their own cases, and run anyone's.",
    };
    const guidance = [
      "Assert structure, not data: the test account's data differs from what a human sees (no chat open, other conversations).",
      `Checks wait ${expectSeconds} s by default${module.waitNetworkIdle === true ? "; goto also waits for the network to go quiet" : ""}. A slow first paint can take 15 s or more: do not lower it; raise it with update_module (expectTimeoutSeconds, waitNetworkIdle) if checks time out.`,
      "Targets: use the roles and names from inspect_page, not from screenshots.",
      "Order: get_module → list_test_cases → get_yaml_reference → inspect_page → validate_test_yaml (live: true) → preview_create_test_case → create_test_case → start_test_run → wait_for_run.",
    ];
    return JSON.stringify({ module, whoMayWrite: who, guidance }, null, 2);
  });

  server.tool({ name: "preview_create_module", description: "Preview creating a module without changing it.", input: z.object({ slug: z.string().min(2).max(40), ...moduleSettingsSchema.shape }) }, async (args) =>
    JSON.stringify(await client.post<unknown>("/modules", args, "modules:write", { dryRun: true }), null, 2));

  server.tool({ name: "create_module", description: "Create a module. Repeat safely with an idempotency key.", input: z.object({ slug: z.string().min(2).max(40), ...moduleSettingsSchema.shape, idempotencyKey: z.string().min(8).max(200).optional() }) }, async (args) => {
    const { idempotencyKey, ...body } = args;
    return JSON.stringify(moduleAnswerSchema.parse(await client.post<unknown>("/modules", body, "modules:write", { idempotencyKey: idempotencyKey ?? LwmTestingClient.idempotencyKey("create_module", body) })), null, 2);
  });

  server.tool({ name: "preview_update_module", description: "Preview changes to an existing module: lists each setting that would change (old → new). The password is never shown.", input: z.object({ id: z.string().uuid(), ...moduleSettingsSchema.shape }) }, async ({ id, ...body }) => {
    const { module } = moduleAnswerSchema.parse(await client.get<unknown>(`/modules/${id}`, "modules:read"));
    const current: Record<string, unknown> = { ...module };
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    for (const [key, to] of Object.entries(body)) {
      if (key === "loginPassword") {
        if (to !== "") {
          changes.loginPassword = { from: "(stored)", to: "(new password)" };
        }
      } else if ((current[key] ?? "") !== (to ?? "")) {
        changes[key] = { from: current[key], to };
      }
    }
    return JSON.stringify({ ok: true, dryRun: true, action: `POST /api/modules/${id}`, changes: Object.keys(changes).length === 0 ? "none" : changes }, null, 2);
  });

  server.tool({ name: "update_module", description: "Update a module. Requires confirmation.", input: z.object({ id: z.string().uuid(), confirm: z.literal(true), ...moduleSettingsSchema.shape, idempotencyKey: z.string().min(8).max(200).optional() }) }, async ({ id, confirm: _confirm, idempotencyKey, ...body }) =>
    JSON.stringify(moduleAnswerSchema.parse(await client.post<unknown>(`/modules/${id}`, body, "modules:write", { confirmation: true, idempotencyKey: idempotencyKey ?? LwmTestingClient.idempotencyKey(`update_module:${id}`, body) })), null, 2));

  server.tool({ name: "delete_module", description: "Delete a module. Requires confirmation.", input: z.object({ id: z.string().uuid(), confirm: z.literal(true), idempotencyKey: z.string().min(8).max(200).optional() }) }, async ({ id, confirm: _confirm, idempotencyKey }) =>
    JSON.stringify(okAnswerSchema.parse(await client.post<unknown>(`/modules/${id}/delete`, {}, "modules:delete", { confirmation: true, idempotencyKey: idempotencyKey ?? LwmTestingClient.idempotencyKey(`delete_module:${id}`, {}) })), null, 2));
}
