import { z } from "zod";
import type { FastMCP } from "@prefecthq/fastmcp-ts/server";
import { LwmTestingClient } from "../client/lwm-testing.js";
import { lineDiff } from "../diff.js";

const testCaseSchema = z.object({
  id: z.string(), moduleId: z.string(), moduleName: z.string(), name: z.string(), yaml: z.string(),
  tier: z.string().nullable(), testCount: z.number(), ownerId: z.string(), ownerName: z.string(),
}).passthrough();
const testCasesAnswerSchema = z.object({ cases: z.array(testCaseSchema) });
const testCaseAnswerSchema = z.object({ case: testCaseSchema });
const validationAnswerSchema = z.object({ ok: z.boolean(), message: z.string().nullable(), tier: z.string().nullable(), tests: z.array(z.string()) }).passthrough();
// Optional metadata: on an update, what is left out stays as it is.
const metadataShape = {
  description: z.string().max(2000).optional().describe("What the test proves."),
  notes: z.string().max(5000).optional().describe("Quirks and context for the next person."),
  preconditions: z.string().max(2000).optional(),
  expectedResult: z.string().max(2000).optional(),
  priority: z.enum(["low", "medium", "high", "critical"]).optional(),
  lifecycle: z.enum(["draft", "active", "deprecated"]).optional(),
  tags: z.array(z.string().min(1).max(30)).max(12).optional().describe("Lowercase letters, digits, dashes."),
  referenceUrl: z.union([z.literal(""), z.string().url()]).optional(),
  changeNote: z.string().max(500).optional().describe("Why this version exists; shown in the case's history."),
};
const versionsAnswerSchema = z.object({ versions: z.array(z.object({}).passthrough()) });
const okAnswerSchema = z.object({ ok: z.literal(true) });

export function addTestCaseTools(server: FastMCP, client: LwmTestingClient): void {
  server.tool({ name: "list_test_cases", description: "List test cases, optionally for one module. Before writing a new case, read the module's existing cases (get_test_case) and call get_yaml_reference.", input: z.object({ moduleId: z.string().uuid().optional() }) }, async ({ moduleId }) => {
    const path = moduleId ? `/cases?moduleId=${encodeURIComponent(moduleId)}` : "/cases";
    return JSON.stringify(testCasesAnswerSchema.parse(await client.get<unknown>(path, "cases:read")), null, 2);
  });

  server.tool({
    name: "get_yaml_reference",
    description: "The test YAML format: file shape, every step with its argument schema and an example, target keys, ARIA roles and rules. Read this before writing YAML; then inspect_page for the real roles and names.",
    input: z.object({}),
  }, async () => JSON.stringify(z.object({}).passthrough().parse(await client.get<unknown>("/cases/reference", "cases:read")), null, 2));

  server.tool({ name: "get_test_case", description: "Get one test case: YAML, metadata (description, notes, preconditions, expected result, priority, status, tags, reference), version, run stats and open-issue count. Read a module's existing cases first so a new one matches their style.", input: z.object({ id: z.string().uuid() }) }, async ({ id }) =>
    JSON.stringify(testCaseAnswerSchema.parse(await client.get<unknown>(`/cases/${id}`, "cases:read")), null, 2));

  server.tool({
    name: "validate_test_yaml",
    description: "Step 3 of writing a case (after get_yaml_reference and inspect_page): validate YAML without saving it. Syntax and rules only, unless live: true with a moduleId: then every target up to the first click/fill is also looked up on the module's real page (nothing is clicked), and missing or ambiguous targets are reported with their YAML line. live takes 10-40 s.",
    input: z.object({ yaml: z.string().min(1).max(200000), live: z.boolean().default(false), moduleId: z.string().uuid().optional() }),
  }, async ({ yaml, live, moduleId }) => {
    if (live && moduleId === undefined) {
      throw new Error("live: true needs a moduleId.");
    }
    const path = live ? "/cases/validate?live=1" : "/cases/validate";
    return JSON.stringify(validationAnswerSchema.parse(await client.post<unknown>(path, { yaml, moduleId }, "cases:read")), null, 2);
  });

  server.tool({ name: "preview_create_test_case", description: "Step 4 of writing a case: preview and validate before saving. Then create_test_case with confirm: true, then start_test_run and wait_for_run.", input: z.object({ moduleId: z.string().uuid(), name: z.string().min(1).max(120), yaml: z.string().min(1).max(200000), ...metadataShape }) }, async (args) => {
    const validation = validationAnswerSchema.parse(await client.post<unknown>("/cases/validate", { yaml: args.yaml }, "cases:read"));
    return JSON.stringify(validation.ok ? { ok: true, dryRun: true, action: "POST /api/cases", body: args, validation } : { ok: false, validation }, null, 2);
  });

  server.tool({ name: "create_test_case", description: "Create a validated test case. Requires confirmation.", input: z.object({ moduleId: z.string().uuid(), name: z.string().min(1).max(120), yaml: z.string().min(1).max(200000), ...metadataShape, confirm: z.literal(true), idempotencyKey: z.string().min(8).max(200).optional() }) }, async ({ confirm: _confirm, idempotencyKey, ...body }) =>
    JSON.stringify(testCaseAnswerSchema.parse(await client.post<unknown>("/cases", body, "cases:write", { confirmation: true, idempotencyKey: idempotencyKey ?? LwmTestingClient.idempotencyKey("create_test_case", body) })), null, 2));

  server.tool({ name: "preview_update_test_case", description: "Preview an update: returns a line diff (- old / + new) of the YAML plus name/module changes and validation. Then update_test_case with confirm: true.", input: z.object({ id: z.string().uuid(), moduleId: z.string().uuid(), name: z.string().min(1).max(120), yaml: z.string().min(1).max(200000), ...metadataShape }) }, async ({ id, ...body }) => {
    const validation = validationAnswerSchema.parse(await client.post<unknown>("/cases/validate", { yaml: body.yaml }, "cases:read"));
    const current = testCaseAnswerSchema.parse(await client.get<unknown>(`/cases/${id}`, "cases:read")).case;
    const yamlDiff = lineDiff(current.yaml, body.yaml);
    const changes = {
      name: current.name === body.name ? "unchanged" : { from: current.name, to: body.name },
      module: current.moduleId === body.moduleId ? "unchanged" : { from: current.moduleId, to: body.moduleId },
      yaml: yamlDiff.length === 0 ? "unchanged" : yamlDiff,
      metadata: Object.fromEntries(
        Object.keys(metadataShape)
          .filter((key) => key !== "changeNote")
          .flatMap((key) => {
            const next = (body as Record<string, unknown>)[key];
            const before = (current as Record<string, unknown>)[key];
            return next === undefined || JSON.stringify(next) === JSON.stringify(before) ? [] : [[key, { from: before, to: next }]];
          }),
      ),
    };
    return JSON.stringify({ ok: validation.ok, dryRun: true, action: `POST /api/cases/${id}`, changes, validation }, null, 2);
  });

  server.tool({ name: "update_test_case", description: "Update a test case. Requires confirmation.", input: z.object({ id: z.string().uuid(), moduleId: z.string().uuid(), name: z.string().min(1).max(120), yaml: z.string().min(1).max(200000), ...metadataShape, confirm: z.literal(true), idempotencyKey: z.string().min(8).max(200).optional() }) }, async ({ id, confirm: _confirm, idempotencyKey, ...body }) =>
    JSON.stringify(testCaseAnswerSchema.parse(await client.post<unknown>(`/cases/${id}`, body, "cases:write", { confirmation: true, idempotencyKey: idempotencyKey ?? LwmTestingClient.idempotencyKey(`update_test_case:${id}`, body) })), null, 2));

  server.tool({ name: "get_test_case_history", description: "Every saved version of a test case, newest first: the YAML, metadata, who changed it and why. Use it to see what changed since an issue was reported or fixed.", input: z.object({ id: z.string().uuid() }) }, async ({ id }) =>
    JSON.stringify(versionsAnswerSchema.parse(await client.get<unknown>(`/cases/${id}/versions`, "cases:read")), null, 2));

  server.tool({ name: "delete_test_case", description: "Delete a test case. Requires confirmation.", input: z.object({ id: z.string().uuid(), confirm: z.literal(true), idempotencyKey: z.string().min(8).max(200).optional() }) }, async ({ id, confirm: _confirm, idempotencyKey }) =>
    JSON.stringify(okAnswerSchema.parse(await client.post<unknown>(`/cases/${id}/delete`, {}, "cases:delete", { confirmation: true, idempotencyKey: idempotencyKey ?? LwmTestingClient.idempotencyKey(`delete_test_case:${id}`, {}) })), null, 2));
}
