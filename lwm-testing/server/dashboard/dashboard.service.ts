import { Injectable } from "@nestjs/common";
import type { IDashboard, IIssue, IRunRecord, IUser, TIssueEventKind } from "../../shared/api";
import { Database } from "../core/database";
import { IssuesService } from "../issues/issues.service";
import { RunsService } from "../runs/runs.service";

const num = (value: string | number | null | undefined): number => Number(value ?? 0);

@Injectable()
export class DashboardService {
  constructor(
    private readonly database: Database,
    private readonly issues: IssuesService,
    private readonly runs: RunsService,
  ) {}

  async summary(user: IUser): Promise<IDashboard> {
    const isAdmin = user.role === "admin";
    const [totals] = await this.database.query<Record<string, string | null>>(
      `SELECT
         (SELECT count(*) FROM modules) AS modules,
         (SELECT count(*) FROM test_cases) AS cases,
         (SELECT count(*) FROM case_results WHERE started_at > now() - interval '7 days') AS results7d,
         (SELECT count(*) FROM case_results WHERE started_at > now() - interval '7 days' AND status IN ('passed','flaky')) AS passed7d,
         (SELECT count(*) FROM runs WHERE started_at > now() - interval '7 days') AS runs7d,
         (SELECT count(*) FROM issues WHERE status = 'open') AS open_issues,
         (SELECT count(*) FROM issues WHERE status = 'fixed') AS ready,
         (SELECT count(*) FROM test_cases c WHERE NOT EXISTS (SELECT 1 FROM case_results r WHERE r.case_id = c.id)) AS never_run,
         (SELECT count(*) FROM test_cases c WHERE (SELECT status FROM case_results r WHERE r.case_id = c.id ORDER BY started_at DESC LIMIT 1) = 'failed') AS failing`,
    );
    const trendRows = await this.database.query<{ day: string; passed: string; failed: string }>(
      `SELECT to_char(d.day, 'YYYY-MM-DD') AS day,
         count(*) FILTER (WHERE r.status IN ('passed','flaky')) AS passed,
         count(*) FILTER (WHERE r.status = 'failed') AS failed
       FROM generate_series(current_date - 13, current_date, interval '1 day') AS d(day)
       LEFT JOIN case_results r ON r.started_at >= d.day AND r.started_at < d.day + interval '1 day'
       GROUP BY d.day ORDER BY d.day`,
    );
    const failing = await this.database.query<{
      id: string;
      name: string;
      module_name: string;
      started_at: Date;
      open_issues: string;
    }>(
      `SELECT c.id, c.name, m.name AS module_name, l.started_at,
         (SELECT count(*) FROM issues i WHERE i.case_id = c.id AND i.status <> 'closed') AS open_issues
       FROM test_cases c JOIN modules m ON m.id = c.module_id
       JOIN LATERAL (SELECT status, started_at FROM case_results r WHERE r.case_id = c.id ORDER BY started_at DESC LIMIT 1) l ON true
       WHERE l.status = 'failed' ORDER BY l.started_at DESC LIMIT 6`,
    );
    const moduleRows = await this.database.query<Record<string, string>>(
      `SELECT m.id, m.name,
         count(c.id) AS cases,
         count(c.id) FILTER (WHERE l.status IN ('passed','flaky')) AS passing,
         count(c.id) FILTER (WHERE l.status = 'failed') AS failing,
         count(c.id) FILTER (WHERE l.status IS NULL) AS never_run,
         (SELECT count(*) FROM issues i WHERE i.module_id = m.id AND i.status <> 'closed') AS open_issues
       FROM modules m
       LEFT JOIN test_cases c ON c.module_id = m.id
       LEFT JOIN LATERAL (SELECT status FROM case_results r WHERE r.case_id = c.id ORDER BY started_at DESC LIMIT 1) l ON true
       GROUP BY m.id, m.name ORDER BY count(c.id) FILTER (WHERE l.status = 'failed') DESC, m.name`,
    );
    const activity = await this.database.query<{
      issue_id: string;
      number: number;
      title: string;
      kind: TIssueEventKind;
      actor_name: string;
      actor_type: "human" | "agent";
      created_at: Date;
    }>(
      `SELECT e.issue_id, i.number, i.title, e.kind, e.actor_name, e.actor_type, e.created_at
       FROM issue_events e JOIN issues i ON i.id = e.issue_id ORDER BY e.created_at DESC LIMIT 8`,
    );
    const [mine] = await this.database.query<Record<string, string>>(
      `SELECT (SELECT count(*) FROM issues WHERE reported_by = $1 AND status <> 'closed') AS reported_open,
              (SELECT count(*) FROM runs WHERE started_by = $1 AND started_at > now() - interval '7 days') AS runs`,
      [user.id],
    );

    const queueKind = isAdmin ? "fix" : "retest";
    const queue = await this.issues.list({
      status: isAdmin ? "open" : "fixed",
      search: "",
    });
    const recent = (await this.runs.list()).slice(0, 6);

    let admin: IDashboard["admin"] = null;
    if (isAdmin) {
      const [figures] = await this.database.query<Record<string, string>>(
        `SELECT (SELECT count(*) FROM users WHERE NOT disabled) AS members,
                (SELECT count(*) FROM machine_tokens WHERE revoked_at IS NULL AND (expires_at IS NULL OR expires_at > now())) AS keys,
                (SELECT count(*) FROM audit_events WHERE actor_type = 'agent' AND created_at > now() - interval '7 days') AS agents`,
      );
      admin = {
        members: num(figures.members),
        activeKeys: num(figures.keys),
        agentActions7d: num(figures.agents),
      };
    }

    const results7d = num(totals.results7d);
    return {
      totals: {
        modules: num(totals.modules),
        cases: num(totals.cases),
        passRate7d: results7d === 0 ? null : num(totals.passed7d) / results7d,
        runs7d: num(totals.runs7d),
        openIssues: num(totals.open_issues),
        readyToRetest: num(totals.ready),
        failingCases: num(totals.failing),
        neverRunCases: num(totals.never_run),
      },
      trend: trendRows.map((row) => ({
        day: row.day,
        passed: num(row.passed),
        failed: num(row.failed),
      })),
      failing: failing.map((row) => ({
        caseId: row.id,
        name: row.name,
        moduleName: row.module_name,
        failedAt: row.started_at.toISOString(),
        openIssues: num(row.open_issues),
      })),
      recentRuns: recent satisfies IRunRecord[],
      queue: { kind: queueKind, issues: queue.issues.slice(0, 5) satisfies IIssue[] },
      mine: { reportedOpen: num(mine.reported_open), runsStarted7d: num(mine.runs) },
      modules: moduleRows.map((row) => ({
        id: row.id,
        name: row.name,
        cases: num(row.cases),
        passing: num(row.passing),
        failing: num(row.failing),
        neverRun: num(row.never_run),
        openIssues: num(row.open_issues),
      })),
      activity: activity.map((row) => ({
        issueId: row.issue_id,
        issueNumber: row.number,
        issueTitle: row.title,
        kind: row.kind,
        actorName: row.actor_name,
        actorType: row.actor_type,
        createdAt: row.created_at.toISOString(),
      })),
      admin,
    };
  }
}
