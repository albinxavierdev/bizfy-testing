import { spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  statSync,
} from "node:fs";
import { extname, join, resolve, sep } from "node:path";
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import type { IRunRecord, IStartRunBody, IUser, TCaseResultStatus } from "../../shared/api";
import { emptyRunState, reduceRun, settleRun } from "../../shared/reducer";
import type { IRunState } from "../../shared/types";
import { liveEventSchema } from "../../engine/reporters/live-events";
import { newRunId } from "../../engine/run-info";
import { CasesService } from "../cases/cases.service";
import type { IConfig } from "../config";
import { Database } from "../core/database";
import { CONFIG } from "../core/tokens";
import { ModulesService } from "../modules/modules.service";
import { buildWorkspace, MODULE_ACCOUNT } from "./workspace";
import type { IWorkspaceCase } from "./workspace";

interface IRunRow {
  id: string;
  scope: string;
  module_id: string | null;
  status: IRunRecord["status"];
  started_by_name: string;
  started_at: Date;
  ended_at: Date | null;
  error: string | null;
  case_total: string;
  case_passed: string;
  case_failed: string;
}

const RUN_SELECT = `SELECT r.*,
  (SELECT count(*) FROM case_results c WHERE c.run_id = r.id) AS case_total,
  (SELECT count(*) FROM case_results c WHERE c.run_id = r.id AND c.status = 'passed') AS case_passed,
  (SELECT count(*) FROM case_results c WHERE c.run_id = r.id AND c.status IN ('failed', 'flaky')) AS case_failed
  FROM runs r`;

const MAX_ACTIVE_RUNS = 2;
const MAX_WAIT_SECONDS = 120;
const WAIT_POLL_MS = 1000;
const LOG_TAIL_BYTES = 2000;
const SHOT_EXTENSIONS = new Set([".png", ".jpg", ".jpeg"]);
/** The engine's run phases, as the record's status. */
const STATUS_OF_PHASE: Record<string, IRunRecord["status"]> = {
  passed: "passed",
  failed: "failed",
  timedout: "failed",
  interrupted: "interrupted",
};

/** A test's status as a case result. */
function resultOf(status: string, wasStopped: boolean): TCaseResultStatus {
  if (wasStopped || status === "interrupted") {
    return "interrupted";
  }
  const map: Record<string, TCaseResultStatus> = {
    passed: "passed",
    flaky: "flaky",
    skipped: "skipped",
  };
  return map[status] ?? "failed";
}

const SEVERITY: TCaseResultStatus[] = ["passed", "skipped", "flaky", "interrupted", "failed"];

/** One case can hold several tests: its result is the worst of them. */
function worstOf(statuses: TCaseResultStatus[]): TCaseResultStatus {
  return statuses.reduce((worst, status) =>
    SEVERITY.indexOf(status) > SEVERITY.indexOf(worst) ? status : worst,
  );
}

function toRecord(row: IRunRow): IRunRecord {
  return {
    id: row.id,
    scope: row.scope,
    moduleId: row.module_id,
    status: row.status,
    startedByName: row.started_by_name,
    startedAt: row.started_at.toISOString(),
    endedAt: row.ended_at?.toISOString() ?? null,
    error: row.error,
    caseTotal: Number(row.case_total),
    casePassed: Number(row.case_passed),
    caseFailed: Number(row.case_failed),
  };
}

@Injectable()
export class RunsService {
  private readonly logger = new Logger("Runs");
  private readonly processes = new Map<string, ChildProcess>();
  private readonly stopped = new Set<string>();

  constructor(
    private readonly database: Database,
    @Inject(CONFIG) private readonly config: IConfig,
    private readonly cases: CasesService,
    private readonly modules: ModulesService,
  ) {}

  async list(): Promise<IRunRecord[]> {
    const rows = await this.database.query<IRunRow>(
      `${RUN_SELECT} ORDER BY r.started_at DESC LIMIT 100`,
    );
    return rows.map(toRecord);
  }

  async get(id: string): Promise<IRunRecord> {
    const rows = await this.database.query<IRunRow>(`${RUN_SELECT} WHERE r.id = $1`, [id]);
    if (!rows[0]) {
      throw new NotFoundException("No such run.");
    }
    return toRecord(rows[0]);
  }

  /** The run once it has ended, or as it is after `seconds` (at most MAX_WAIT_SECONDS). */
  async waitUntilEnded(id: string, seconds: number): Promise<IRunRecord> {
    const deadline = Date.now() + Math.min(Math.max(seconds, 0), MAX_WAIT_SECONDS) * 1000;
    let run = await this.get(id);
    while (run.status === "running" && Date.now() < deadline) {
      await new Promise((done) => setTimeout(done, WAIT_POLL_MS));
      run = await this.get(id);
    }
    return run;
  }

  async start(body: IStartRunBody, user: IUser): Promise<IRunRecord> {
    const selected = await this.selectCases(body);
    const module = await this.modules.row(selected.moduleId);
    if (module.base_url === "") {
      throw new BadRequestException(
        `The module "${module.name}" has no website address yet. Open the module and add one.`,
      );
    }
    if (module.server_account !== null && !this.serverAccountReady(module.server_account)) {
      throw new BadRequestException(
        `This module signs in as ${module.server_account}, but the server has no QA_${module.server_account}_EMAIL / _PASSWORD. Open the module and set a login.`,
      );
    }
    if (this.processes.size >= MAX_ACTIVE_RUNS) {
      throw new ConflictException(
        `${MAX_ACTIVE_RUNS} runs are already going. Wait for one to finish.`,
      );
    }

    const id = newRunId();
    const runDir = join(this.config.dataDir, "runs", id);
    mkdirSync(runDir, { recursive: true });
    const workspace = buildWorkspace(this.config.projectRoot, runDir, module, selected.cases);
    await this.database.query(
      "INSERT INTO runs (id, module_id, case_id, scope, status, started_by, started_by_name) VALUES ($1, $2, $3, $4, 'running', $5, $6)",
      [id, module.id, body.caseId ?? null, selected.label, user.id, user.name],
    );
    const account: Record<string, string> =
      module.server_account === null && module.login_email !== null
        ? {
            [`QA_${MODULE_ACCOUNT}_EMAIL`]: module.login_email,
            [`QA_${MODULE_ACCOUNT}_PASSWORD`]: this.modules.password(module) ?? "",
          }
        : {};
    this.launch(id, runDir, workspace, module.slug, account);
    return this.get(id);
  }

  stop(id: string): void {
    const child = this.processes.get(id);
    if (!child?.pid) {
      throw new NotFoundException("This run is not going.");
    }
    this.stopped.add(id);
    // The run is its own process group: stopping the group stops its browsers too.
    process.kill(-child.pid, "SIGTERM");
  }

  /** The run's state, rebuilt from its events (the same reducer the web app would use). */
  state(id: string): IRunState {
    const state = emptyRunState();
    const file = join(this.outDir(id), "events.ndjson");
    if (!existsSync(file)) {
      return state;
    }
    for (const line of readFileSync(file, "utf8").split("\n")) {
      if (line.trim() === "") {
        continue;
      }
      try {
        const parsed = liveEventSchema.safeParse(JSON.parse(line));
        if (parsed.success) {
          reduceRun(state, parsed.data);
        }
      } catch {
        // A line being written: the next poll has it whole.
      }
    }
    if (!this.processes.has(id)) {
      settleRun(state);
    }
    return state;
  }

  /** A screenshot of a run, or undefined: only images under shots/, inside the run's folder. */
  shotPath(id: string, relative: string): string | undefined {
    const root = resolve(this.outDir(id), "shots");
    const target = resolve(this.outDir(id), relative);
    const allowed =
      target.startsWith(root + sep) && SHOT_EXTENSIONS.has(extname(target).toLowerCase());
    return allowed && existsSync(target) ? target : undefined;
  }

  /** A run left going by a server that stopped is over. */
  async recoverOrphans(): Promise<void> {
    await this.database.query(
      "UPDATE runs SET status = 'interrupted', ended_at = now(), error = 'The server stopped during this run.' WHERE status = 'running'",
    );
  }

  private outDir(id: string): string {
    if (!/^[A-Za-z0-9-]+$/.test(id)) {
      throw new NotFoundException("No such run.");
    }
    return join(this.config.dataDir, "runs", id, "out");
  }

  private async selectCases(
    body: IStartRunBody,
  ): Promise<{ label: string; moduleId: string; cases: IWorkspaceCase[] }> {
    if (body.caseId !== undefined) {
      const testCase = await this.cases.get(body.caseId);
      const module = await this.modules.row(testCase.moduleId);
      return {
        label: `${module.name} › ${testCase.name}`,
        moduleId: module.id,
        cases: [{ moduleSlug: module.slug, caseId: testCase.id, yaml: testCase.yaml }],
      };
    }
    const module = await this.modules.row(body.moduleId ?? "");
    const inModule = await this.cases.list(module.id);
    if (inModule.length === 0) {
      throw new BadRequestException("This module has no test cases yet.");
    }
    return {
      label: `Module ${module.name}`,
      moduleId: module.id,
      cases: inModule.map((testCase) => ({
        moduleSlug: module.slug,
        caseId: testCase.id,
        yaml: testCase.yaml,
      })),
    };
  }

  private launch(
    id: string,
    runDir: string,
    workspace: string,
    environmentName: string,
    account: Record<string, string>,
  ): void {
    const logPath = join(runDir, "run.log");
    const logFd = openSync(logPath, "a");
    // Only what a run needs: never the database URL or the server's other settings.
    const environment: NodeJS.ProcessEnv = {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      LANG: process.env.LANG,
      FORCE_COLOR: "0",
      E2E_ROOT: workspace,
      E2E_RUN_DIR: join(runDir, "out"),
      E2E_RUN_ID: id,
      E2E_ENV: environmentName,
      E2E_PROFILE: "full",
      E2E_AUTH_DIR: join(this.config.dataDir, "auth"),
      ...this.config.qaVariables,
      ...account,
    };
    const child = spawn(
      process.execPath,
      [
        require.resolve("@playwright/test/cli"),
        "test",
        "--config",
        join(this.config.projectRoot, "playwright.config.ts"),
      ],
      {
        cwd: this.config.projectRoot,
        env: environment,
        detached: true,
        stdio: ["ignore", logFd, logFd],
      },
    );
    closeSync(logFd);
    this.processes.set(id, child);
    child.on(
      "error",
      (error) =>
        void this.finish(id, logPath, `Could not start the run: ${error.message}`, account),
    );
    child.on("exit", () => void this.finish(id, logPath, null, account));
  }

  private async finish(
    id: string,
    logPath: string,
    startError: string | null,
    account: Record<string, string>,
  ): Promise<void> {
    if (!this.processes.delete(id)) {
      return;
    }
    const wasStopped = this.stopped.delete(id);
    const state = this.state(id);
    let status: IRunRecord["status"] = STATUS_OF_PHASE[state.phase] ?? "error";
    if (wasStopped) {
      status = "interrupted";
    }
    const error = status === "error" ? (startError ?? this.logTail(logPath, account)) : null;
    await this.database.query(
      "UPDATE runs SET status = $2, ended_at = now(), error = $3 WHERE id = $1",
      [id, status, error],
    );
    await this.recordResults(id, state, wasStopped);
    this.logger.log(`Run ${id} ended: ${status}`);
  }

  private serverAccountReady(name: string): boolean {
    return Boolean(
      this.config.qaVariables[`QA_${name}_EMAIL`] && this.config.qaVariables[`QA_${name}_PASSWORD`],
    );
  }

  /** Each test case's result in this run, kept for the cards ("last run"). A case is one file. */
  private async recordResults(id: string, state: IRunState, wasStopped: boolean): Promise<void> {
    const byCase = new Map<string, TCaseResultStatus[]>();
    const totalMs = new Map<string, number>();
    for (const test of Object.values(state.tests)) {
      const caseId = /([0-9a-f-]{36})\.test\.yaml$/.exec(test.file ?? "")?.[1];
      if (caseId === undefined) {
        continue;
      }
      byCase.set(caseId, [...(byCase.get(caseId) ?? []), resultOf(test.status, wasStopped)]);
      totalMs.set(caseId, (totalMs.get(caseId) ?? 0) + (test.ms ?? 0));
    }
    const run = await this.get(id);
    for (const [caseId, statuses] of byCase) {
      await this.database.query(
        `INSERT INTO case_results (case_id, run_id, status, ms, started_by_name, started_at)
         SELECT c.id, $2, $3, $4, $5, $6 FROM test_cases c WHERE c.id = $1`,
        [
          caseId,
          id,
          worstOf(statuses),
          totalMs.get(caseId) ?? null,
          run.startedByName,
          run.startedAt,
        ],
      );
    }
  }

  /** The end of a run's log, with every account value removed. */
  private logTail(logPath: string, account: Record<string, string>): string {
    const size = statSync(logPath).size;
    const length = Math.min(size, LOG_TAIL_BYTES);
    const buffer = Buffer.alloc(length);
    const fd = openSync(logPath, "r");
    try {
      readSync(fd, buffer, 0, length, size - length);
    } finally {
      closeSync(fd);
    }
    return [...Object.values(this.config.qaVariables), ...Object.values(account)]
      .filter((secret) => secret !== "")
      .reduce((text, secret) => text.replaceAll(secret, "[redacted]"), buffer.toString("utf8"));
  }
}
