import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type {
  ICreateIssueBody,
  IIssue,
  IIssueEvent,
  IIssuesQuery,
  IRetestIssueBody,
  IUser,
  TIssueEventKind,
  TIssueSeverity,
  TIssueStatus,
} from "../../shared/api";
import { CasesService } from "../cases/cases.service";
import { Database } from "../core/database";
import { RunsService } from "../runs/runs.service";
import { summarizeRun } from "../runs/summary";

interface IIssueRow {
  id: string;
  number: number;
  title: string;
  description: string;
  severity: TIssueSeverity;
  status: TIssueStatus;
  case_id: string | null;
  case_name: string;
  module_id: string | null;
  module_name: string;
  run_id: string | null;
  failed_step: string;
  reported_by_name: string;
  fixed_by_name: string | null;
  fixed_at: Date | null;
  fix_note: string;
  fixed_in_version: number | null;
  closed_at: Date | null;
  reopen_count: number;
  comment_count: string;
  created_at: Date;
  updated_at: Date;
}

interface IEventRow {
  id: string;
  kind: TIssueEventKind;
  actor_name: string;
  actor_type: IIssueEvent["actorType"];
  note: string;
  run_id: string | null;
  case_version: number | null;
  created_at: Date;
}

const SELECT = `SELECT i.*, (SELECT count(*) FROM issue_events e WHERE e.issue_id = i.id AND e.kind = 'comment') AS comment_count FROM issues i`;

function toIssue(row: IIssueRow): IIssue {
  return {
    id: row.id,
    number: row.number,
    title: row.title,
    description: row.description,
    severity: row.severity,
    status: row.status,
    caseId: row.case_id,
    caseName: row.case_name,
    moduleId: row.module_id,
    moduleName: row.module_name,
    runId: row.run_id,
    failedStep: row.failed_step,
    reportedByName: row.reported_by_name,
    fixedByName: row.fixed_by_name,
    fixedAt: row.fixed_at?.toISOString() ?? null,
    fixNote: row.fix_note,
    fixedInVersion: row.fixed_in_version,
    closedAt: row.closed_at?.toISOString() ?? null,
    reopenCount: row.reopen_count,
    commentCount: Number(row.comment_count),
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

function toEvent(row: IEventRow): IIssueEvent {
  return {
    id: row.id,
    kind: row.kind,
    actorName: row.actor_name,
    actorType: row.actor_type,
    note: row.note,
    runId: row.run_id,
    caseVersion: row.case_version,
    createdAt: row.created_at.toISOString(),
  };
}

/** Who did it: a person in the web app, or an AI agent using a person's API key. */
export type TActorKind = "human" | "agent";

@Injectable()
export class IssuesService {
  constructor(
    private readonly database: Database,
    private readonly cases: CasesService,
    private readonly runs: RunsService,
  ) {}

  async list(query: IIssuesQuery): Promise<{
    issues: IIssue[];
    counts: { open: number; fixed: number; closed: number };
  }> {
    const conditions: string[] = [];
    const values: unknown[] = [];
    const add = (condition: string, value: unknown): void => {
      values.push(value);
      conditions.push(condition.replace("?", `$${values.length}`));
    };
    if (query.moduleId) {
      add("i.module_id = ?", query.moduleId);
    }
    if (query.caseId) {
      add("i.case_id = ?", query.caseId);
    }
    if (query.search) {
      add(
        "(i.title ILIKE ? OR i.case_name ILIKE ? OR i.description ILIKE ?)",
        `%${query.search.replace(/[%_\\]/g, "\\$&")}%`,
      );
    }
    // Counts follow the other filters, so the tabs always add up to what the list can show.
    const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const counted = await this.database.query<{ status: TIssueStatus; total: string }>(
      `SELECT i.status, count(*) AS total FROM issues i ${where} GROUP BY i.status`,
      values,
    );
    const counts = { open: 0, fixed: 0, closed: 0 };
    for (const row of counted) {
      counts[row.status] = Number(row.total);
    }
    if (query.status) {
      add("i.status = ?", query.status);
    }
    const filter = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const rows = await this.database.query<IIssueRow>(
      `${SELECT} ${filter} ORDER BY (i.status = 'closed'), i.updated_at DESC LIMIT 500`,
      values,
    );
    return { issues: rows.map(toIssue), counts };
  }

  async get(id: string): Promise<{ issue: IIssue; events: IIssueEvent[] }> {
    const rows = await this.database.query<IIssueRow>(`${SELECT} WHERE i.id = $1`, [id]);
    if (!rows[0]) {
      throw new NotFoundException("No such issue.");
    }
    const events = await this.database.query<IEventRow>(
      "SELECT * FROM issue_events WHERE issue_id = $1 ORDER BY created_at, id",
      [id],
    );
    return { issue: toIssue(rows[0]), events: events.map(toEvent) };
  }

  async create(
    body: ICreateIssueBody,
    user: IUser,
    kind: TActorKind,
  ): Promise<{ issue: IIssue; events: IIssueEvent[] }> {
    const testCase = await this.cases.get(body.caseId);
    const failedStep = body.failedStep ?? (await this.failedStepOf(body.runId, testCase.name));
    const duplicate = await this.database.query<{ number: number }>(
      "SELECT number FROM issues WHERE case_id = $1 AND status <> 'closed' AND lower(title) = lower($2)",
      [body.caseId, body.title],
    );
    if (duplicate[0]) {
      throw new ConflictException(`Issue #${duplicate[0].number} already reports this.`);
    }
    if (body.runId !== undefined) {
      await this.runs.get(body.runId);
    }
    const rows = await this.database.query<{ id: string }>(
      `INSERT INTO issues (case_id, case_name, module_id, module_name, title, description, severity,
         run_id, failed_step, reported_by, reported_by_name)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
      [
        testCase.id,
        testCase.name,
        testCase.moduleId,
        testCase.moduleName,
        body.title,
        body.description,
        body.severity,
        body.runId ?? null,
        failedStep,
        user.id,
        user.name,
      ],
    );
    await this.record(rows[0].id, "opened", user, kind, body.description, {
      runId: body.runId ?? null,
      caseVersion: testCase.version,
    });
    return this.get(rows[0].id);
  }

  async comment(id: string, note: string, user: IUser, kind: TActorKind): Promise<void> {
    await this.get(id);
    await this.record(id, "comment", user, kind, note, {});
    await this.touch(id);
  }

  /** Admin only (the controller enforces it): the change is made, the issue waits for a retest. */
  async fix(id: string, note: string, user: IUser, kind: TActorKind): Promise<void> {
    const { issue } = await this.get(id);
    if (issue.status === "fixed") {
      throw new ConflictException("This issue is already marked fixed and waits for a retest.");
    }
    if (issue.status === "closed") {
      throw new ConflictException("This issue is closed. Reopen it first.");
    }
    const version = issue.caseId ? (await this.cases.get(issue.caseId)).version : null;
    await this.database.query(
      `UPDATE issues SET status = 'fixed', fixed_by_name = $2, fixed_at = now(), fix_note = $3,
         fixed_in_version = $4, updated_at = now() WHERE id = $1`,
      [id, user.name, note, version],
    );
    await this.record(id, "fixed", user, kind, note, { caseVersion: version });
  }

  /** The team retests a fixed issue: a pass closes it, a failure sends it back to open. */
  async retest(id: string, body: IRetestIssueBody, user: IUser, kind: TActorKind): Promise<void> {
    const { issue } = await this.get(id);
    if (issue.status !== "fixed" || !issue.fixedAt) {
      throw new ConflictException("Only an issue marked fixed can be retested.");
    }
    let passed = body.result === "passed";
    if (body.runId !== undefined) {
      if (!issue.caseId) {
        throw new BadRequestException("The test case of this issue no longer exists.");
      }
      const found = await this.database.query<{ status: string; started_at: Date }>(
        "SELECT status, started_at FROM case_results WHERE case_id = $1 AND run_id = $2",
        [issue.caseId, body.runId],
      );
      if (!found[0]) {
        throw new BadRequestException("That run has no result for this issue's test case.");
      }
      if (found[0].started_at.getTime() < new Date(issue.fixedAt).getTime()) {
        throw new BadRequestException("That run started before the issue was marked fixed.");
      }
      passed = found[0].status === "passed" || found[0].status === "flaky";
    }
    const caseVersion = issue.caseId ? (await this.cases.get(issue.caseId)).version : null;
    if (passed) {
      await this.database.query(
        "UPDATE issues SET status = 'closed', closed_at = now(), updated_at = now() WHERE id = $1",
        [id],
      );
      await this.record(id, "retest_passed", user, kind, body.note, {
        runId: body.runId ?? null,
        caseVersion,
      });
      return;
    }
    await this.database.query(
      `UPDATE issues SET status = 'open', fixed_by_name = NULL, fixed_at = NULL, fixed_in_version = NULL,
         reopen_count = reopen_count + 1, updated_at = now() WHERE id = $1`,
      [id],
    );
    await this.record(id, "retest_failed", user, kind, body.note, {
      runId: body.runId ?? null,
      caseVersion,
    });
  }

  async reopen(id: string, note: string, user: IUser, kind: TActorKind): Promise<void> {
    const { issue } = await this.get(id);
    if (issue.status === "open") {
      throw new ConflictException("This issue is already open.");
    }
    await this.database.query(
      `UPDATE issues SET status = 'open', fixed_by_name = NULL, fixed_at = NULL, fixed_in_version = NULL,
         closed_at = NULL, reopen_count = reopen_count + 1, updated_at = now() WHERE id = $1`,
      [id],
    );
    await this.record(id, "reopened", user, kind, note, {});
  }

  private async touch(id: string): Promise<void> {
    await this.database.query("UPDATE issues SET updated_at = now() WHERE id = $1", [id]);
  }

  private async record(
    issueId: string,
    kind: TIssueEventKind,
    user: IUser,
    actorKind: TActorKind,
    note: string,
    extra: { runId?: string | null; caseVersion?: number | null },
  ): Promise<void> {
    await this.database.query(
      `INSERT INTO issue_events (issue_id, kind, actor_id, actor_name, actor_type, note, run_id, case_version)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        issueId,
        kind,
        user.id,
        user.name,
        actorKind,
        note,
        extra.runId ?? null,
        extra.caseVersion ?? null,
      ],
    );
  }

  /** The failed step of a run, so the reporter does not have to type it; empty when unknown. */
  private async failedStepOf(runId: string | undefined, caseName: string): Promise<string> {
    if (runId === undefined) {
      return "";
    }
    try {
      const run = await this.runs.get(runId);
      const summary = summarizeRun(run, this.runs.state(runId));
      const failure =
        summary.failed.find((test) => test.title.includes(caseName)) ?? summary.failed[0];
      return failure?.failedStep ?? "";
    } catch {
      return "";
    }
  }
}
