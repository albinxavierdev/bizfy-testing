import { z } from "zod";
import type { FastMCP } from "@prefecthq/fastmcp-ts/server";
import { LwmTestingClient } from "../client/lwm-testing.js";

const issueSchema = z.object({
  id: z.string(), number: z.number(), title: z.string(), status: z.enum(["open", "fixed", "closed"]),
  severity: z.string(), caseId: z.string().nullable(), caseName: z.string(), moduleName: z.string(),
}).passthrough();
const issuesAnswerSchema = z.object({ issues: z.array(issueSchema), counts: z.object({ open: z.number(), fixed: z.number(), closed: z.number() }) });
const issueAnswerSchema = z.object({ issue: issueSchema, events: z.array(z.object({}).passthrough()) });

const note = z.string().min(1).max(2000);
const key = z.string().min(8).max(200).optional();

const WORKFLOW =
  "Workflow: a member reports (open) -> an ADMIN fixes it in code and marks it fixed (\"Ready to retest\") -> another member retests: a passing retest closes it (\"Verified\"), a failing one reopens it. Every step is kept in the issue's history.";

export function addIssueTools(server: FastMCP, client: LwmTestingClient): void {
  const show = (answer: unknown): string => JSON.stringify(issueAnswerSchema.parse(answer), null, 2);

  server.tool({
    name: "list_issues",
    description: `List open issues (failed tests the team reported) with counts per status. Filter by status (open | fixed | closed), module, test case or text. ${WORKFLOW}`,
    input: z.object({
      status: z.enum(["open", "fixed", "closed"]).optional(),
      moduleId: z.string().uuid().optional(),
      caseId: z.string().uuid().optional(),
      search: z.string().max(100).optional(),
    }),
  }, async (args) => {
    const query = new URLSearchParams();
    for (const [name, value] of Object.entries(args)) {
      if (value !== undefined && value !== "") {
        query.set(name, value);
      }
    }
    return JSON.stringify(issuesAnswerSchema.parse(await client.get<unknown>(`/issues?${query.toString()}`, "issues:read")), null, 2);
  });

  server.tool({
    name: "get_issue",
    description: "One issue with its full history (reported, comments, fix notes, retests, reopenings), the failing run and the test case version it was fixed in.",
    input: z.object({ id: z.string().uuid() }),
  }, async ({ id }) => show(await client.get<unknown>(`/issues/${id}`, "issues:read")));

  server.tool({
    name: "report_issue",
    description: "Report a failed test as an open issue. Check first that the failure is a real problem and not a wrong selector in the YAML (use get_run, then fix the YAML instead). Pass runId of the failing run: the failed step is read from it. Requires confirm: true.",
    input: z.object({
      caseId: z.string().uuid(),
      title: z.string().min(3).max(160),
      description: z.string().max(5000).optional().describe("Expected vs actual, and anything that helps find the cause."),
      severity: z.enum(["low", "medium", "high", "critical"]).default("medium"),
      runId: z.string().min(1).optional(),
      failedStep: z.string().max(300).optional(),
      confirm: z.literal(true),
      idempotencyKey: key,
    }),
  }, async ({ confirm: _confirm, idempotencyKey, ...body }) =>
    show(await client.post<unknown>("/issues", body, "issues:write", { confirmation: true, idempotencyKey })));

  server.tool({
    name: "comment_on_issue",
    description: "Add a comment to an issue's history.",
    input: z.object({ id: z.string().uuid(), note, idempotencyKey: key }),
  }, async ({ id, note: text, idempotencyKey }) =>
    show(await client.post<unknown>(`/issues/${id}/comment`, { note: text }, "issues:write", { idempotencyKey })));

  server.tool({
    name: "mark_issue_fixed",
    description: "ADMIN ONLY (the key's owner must be an admin and the key needs the issues:resolve scope). Call it after the code or test case was changed: say what was changed. The issue then waits for a team member to retest. Requires confirm: true.",
    input: z.object({ id: z.string().uuid(), note, confirm: z.literal(true), idempotencyKey: key }),
  }, async ({ id, note: text, idempotencyKey }) =>
    show(await client.post<unknown>(`/issues/${id}/fix`, { note: text }, "issues:resolve", { confirmation: true, idempotencyKey })));

  server.tool({
    name: "retest_issue",
    description: "Record the retest of an issue that is marked fixed. Best: run the case (start_test_run, wait_for_run) and pass that runId: the result is read from the run, which must have started after the fix. A passing retest closes the issue; a failing one reopens it. Without a run you must state result yourself. Requires confirm: true.",
    input: z.object({
      id: z.string().uuid(),
      runId: z.string().min(1).optional(),
      result: z.enum(["passed", "failed"]).optional(),
      note: z.string().max(2000).default(""),
      confirm: z.literal(true),
      idempotencyKey: key,
    }),
  }, async ({ id, confirm: _confirm, idempotencyKey, ...body }) => {
    if (body.runId === undefined && body.result === undefined) {
      throw new Error("Give the runId of the retest, or its result.");
    }
    return show(await client.post<unknown>(`/issues/${id}/retest`, body, "issues:write", { confirmation: true, idempotencyKey }));
  });

  server.tool({
    name: "reopen_issue",
    description: "Reopen a fixed or closed issue that is not really solved. Say why. Requires confirm: true.",
    input: z.object({ id: z.string().uuid(), note, confirm: z.literal(true), idempotencyKey: key }),
  }, async ({ id, note: text, idempotencyKey }) =>
    show(await client.post<unknown>(`/issues/${id}/reopen`, { note: text }, "issues:write", { confirmation: true, idempotencyKey })));
}
