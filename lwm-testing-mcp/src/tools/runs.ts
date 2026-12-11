import { z } from "zod";
import type { FastMCP } from "@prefecthq/fastmcp-ts/server";
import { LwmTestingClient } from "../client/lwm-testing.js";

const runRecordSchema = z.object({
  id: z.string(), scope: z.string(), moduleId: z.string().nullable(), status: z.string(),
  startedByName: z.string(), startedAt: z.string(), endedAt: z.string().nullable(), error: z.string().nullable(),
}).passthrough();
const runsAnswerSchema = z.object({ runs: z.array(runRecordSchema) });
const runDetailAnswerSchema = z.object({}).passthrough();
const runStartedAnswerSchema = z.object({ run: runRecordSchema });

export function addRunTools(server: FastMCP, client: LwmTestingClient): void {
  server.tool({ name: "list_runs", description: "List recent lwm-testing runs.", input: z.object({}) }, async () =>
    JSON.stringify(runsAnswerSchema.parse(await client.get<unknown>("/runs", "runs:read")), null, 2));

  server.tool({
    name: "get_run",
    description: "Get a run. Default: a short summary (status, counts, and per failed test the failed step, YAML line, error and hints). Pass detail: true for the full run state (thousands of lines).",
    input: z.object({ id: z.string().min(1), detail: z.boolean().optional() }),
  }, async ({ id, detail }) => {
    const path = `/runs/${encodeURIComponent(id)}${detail ? "" : "?summary=1"}`;
    return JSON.stringify(runDetailAnswerSchema.parse(await client.get<unknown>(path, "runs:read")), null, 2);
  });

  server.tool({
    name: "wait_for_run",
    description: "Wait until a run ends (or timeoutSec passes, max 120), then return its short summary. Runs take 1-2 minutes: call this after start_test_run / start_module_run instead of polling get_run. If status is still running, call it again.",
    input: z.object({ id: z.string().min(1), timeoutSec: z.number().int().min(1).max(120).default(60) }),
  }, async ({ id, timeoutSec }) =>
    JSON.stringify(runDetailAnswerSchema.parse(await client.get<unknown>(`/runs/${encodeURIComponent(id)}?summary=1&wait=${timeoutSec}`, "runs:read")), null, 2));

  server.tool({ name: "start_module_run", description: "Start every test in a module.", input: z.object({ moduleId: z.string().uuid(), confirm: z.literal(true).optional(), idempotencyKey: z.string().min(8).max(200).optional() }) }, async ({ moduleId, idempotencyKey }) => {
    const body = { moduleId };
    return JSON.stringify(runStartedAnswerSchema.parse(await client.post<unknown>("/runs", body, "runs:start", { idempotencyKey: idempotencyKey ?? LwmTestingClient.idempotencyKey("start_module_run", body) })), null, 2);
  });

  server.tool({ name: "start_test_run", description: "Start one test case.", input: z.object({ caseId: z.string().uuid(), confirm: z.literal(true).optional(), idempotencyKey: z.string().min(8).max(200).optional() }) }, async ({ caseId, idempotencyKey }) => {
    const body = { caseId };
    return JSON.stringify(runStartedAnswerSchema.parse(await client.post<unknown>("/runs", body, "runs:start", { idempotencyKey: idempotencyKey ?? LwmTestingClient.idempotencyKey("start_test_run", body) })), null, 2);
  });

  server.tool({ name: "stop_run", description: "Stop a running test. Requires confirmation.", input: z.object({ id: z.string().min(1), confirm: z.literal(true), idempotencyKey: z.string().min(8).max(200).optional() }) }, async ({ id, confirm: _confirm, idempotencyKey }) =>
    JSON.stringify(z.object({ ok: z.literal(true) }).parse(await client.post<unknown>(`/runs/${encodeURIComponent(id)}/stop`, {}, "runs:stop", { confirmation: true, idempotencyKey: idempotencyKey ?? LwmTestingClient.idempotencyKey(`stop_run:${id}`, {}) })), null, 2));
}
