import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { parse } from "yaml";
import type {
  ICaseVersion,
  ISaveTestCaseBody,
  ITestCase,
  IUser,
  TCaseLifecycle,
  TCasePriority,
  TCaseResultStatus,
} from "../../shared/api";
import { Database } from "../core/database";
import { validateTestYaml } from "./validate";

interface ICaseRow {
  id: string;
  module_id: string;
  module_name: string;
  name: string;
  yaml: string;
  owner_id: string;
  owner_name: string | null;
  updated_by_name: string | null;
  created_at: Date;
  updated_at: Date;
  last_run_id: string | null;
  last_status: TCaseResultStatus | null;
  last_ms: number | null;
  last_started_at: Date | null;
  last_started_by: string | null;
  history: TCaseResultStatus[] | null;
  running: boolean;
  description: string;
  notes: string;
  preconditions: string;
  expected_result: string;
  priority: TCasePriority;
  lifecycle: TCaseLifecycle;
  tags: string[];
  reference_url: string;
  version: number;
  run_count: string;
  pass_count: string;
  fail_count: string;
  avg_ms: string | null;
  last_failed_at: Date | null;
  open_issues: string;
}

interface IVersionRow {
  version: number;
  name: string;
  yaml: string;
  description: string;
  notes: string;
  preconditions: string;
  expected_result: string;
  priority: TCasePriority;
  lifecycle: TCaseLifecycle;
  tags: string[];
  reference_url: string;
  change_note: string;
  changed_by_name: string;
  created_at: Date;
}

/** The fields a version keeps besides the YAML. */
interface IMeta {
  description: string;
  notes: string;
  preconditions: string;
  expectedResult: string;
  priority: TCasePriority;
  lifecycle: TCaseLifecycle;
  tags: string[];
  referenceUrl: string;
}

// One row per case: its author, who last changed it, its latest result and its recent results.
const SELECT = `SELECT c.id, c.module_id, m.name AS module_name, c.name, c.yaml, c.owner_id,
    u.name AS owner_name, e.name AS updated_by_name, c.created_at, c.updated_at,
    l.run_id AS last_run_id, l.status AS last_status, l.ms AS last_ms,
    l.started_at AS last_started_at, l.started_by_name AS last_started_by,
    (SELECT array_agg(h.status ORDER BY h.started_at) FROM
      (SELECT status, started_at FROM case_results WHERE case_id = c.id ORDER BY started_at DESC LIMIT 10) h) AS history,
    EXISTS (SELECT 1 FROM runs r WHERE r.status = 'running' AND (r.case_id = c.id OR (r.case_id IS NULL AND r.module_id = c.module_id))) AS running,
    c.description, c.notes, c.preconditions, c.expected_result, c.priority, c.lifecycle, c.tags, c.reference_url, c.version,
    (SELECT count(*) FROM case_results x WHERE x.case_id = c.id) AS run_count,
    (SELECT count(*) FROM case_results x WHERE x.case_id = c.id AND x.status IN ('passed', 'flaky')) AS pass_count,
    (SELECT count(*) FROM case_results x WHERE x.case_id = c.id AND x.status = 'failed') AS fail_count,
    (SELECT round(avg(x.ms)) FROM case_results x WHERE x.case_id = c.id AND x.ms IS NOT NULL) AS avg_ms,
    (SELECT max(x.started_at) FROM case_results x WHERE x.case_id = c.id AND x.status = 'failed') AS last_failed_at,
    (SELECT count(*) FROM issues i WHERE i.case_id = c.id AND i.status <> 'closed') AS open_issues
  FROM test_cases c
  JOIN modules m ON m.id = c.module_id
  LEFT JOIN users u ON u.id = c.owner_id
  LEFT JOIN users e ON e.id = c.updated_by
  LEFT JOIN LATERAL (SELECT * FROM case_results r WHERE r.case_id = c.id ORDER BY r.started_at DESC LIMIT 1) l ON true`;

/** The tier and the number of tests a YAML file declares; null when it cannot be read. */
function summarize(yaml: string): { tier: string | null; testCount: number } {
  try {
    const document: unknown = parse(yaml);
    if (typeof document !== "object" || document === null) {
      return { tier: null, testCount: 0 };
    }
    const tier = "tier" in document && typeof document.tier === "string" ? document.tier : null;
    const tests = "tests" in document && Array.isArray(document.tests) ? document.tests.length : 0;
    return { tier, testCount: tests };
  } catch {
    return { tier: null, testCount: 0 };
  }
}

function toCase(row: ICaseRow): ITestCase {
  return {
    id: row.id,
    moduleId: row.module_id,
    moduleName: row.module_name,
    name: row.name,
    yaml: row.yaml,
    ...summarize(row.yaml),
    ownerId: row.owner_id,
    ownerName: row.owner_name ?? "Former member",
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    updatedByName: row.updated_by_name ?? row.owner_name ?? "Former member",
    lastRun:
      row.last_run_id && row.last_status && row.last_started_at
        ? {
            runId: row.last_run_id,
            status: row.last_status,
            ms: row.last_ms,
            startedAt: row.last_started_at.toISOString(),
            startedByName: row.last_started_by ?? "",
          }
        : null,
    running: row.running,
    history: row.history ?? [],
    description: row.description,
    notes: row.notes,
    preconditions: row.preconditions,
    expectedResult: row.expected_result,
    priority: row.priority,
    lifecycle: row.lifecycle,
    tags: row.tags,
    referenceUrl: row.reference_url,
    version: row.version,
    stats: {
      runs: Number(row.run_count),
      passed: Number(row.pass_count),
      failed: Number(row.fail_count),
      averageMs: row.avg_ms === null ? null : Number(row.avg_ms),
      lastFailedAt: row.last_failed_at?.toISOString() ?? null,
    },
    openIssues: Number(row.open_issues),
  };
}

function metaOf(testCase: ITestCase): IMeta {
  return {
    description: testCase.description,
    notes: testCase.notes,
    preconditions: testCase.preconditions,
    expectedResult: testCase.expectedResult,
    priority: testCase.priority,
    lifecycle: testCase.lifecycle,
    tags: testCase.tags,
    referenceUrl: testCase.referenceUrl,
  };
}

/** The saved metadata with whatever the request states laid over it. */
function mergeMeta(base: IMeta, body: ISaveTestCaseBody): IMeta {
  return {
    description: body.description ?? base.description,
    notes: body.notes ?? base.notes,
    preconditions: body.preconditions ?? base.preconditions,
    expectedResult: body.expectedResult ?? base.expectedResult,
    priority: body.priority ?? base.priority,
    lifecycle: body.lifecycle ?? base.lifecycle,
    tags: body.tags ? [...new Set(body.tags)] : base.tags,
    referenceUrl: body.referenceUrl ?? base.referenceUrl,
  };
}

const DEFAULT_META: IMeta = {
  description: "",
  notes: "",
  preconditions: "",
  expectedResult: "",
  priority: "medium",
  lifecycle: "active",
  tags: [],
  referenceUrl: "",
};

function toVersion(row: IVersionRow): ICaseVersion {
  return {
    version: row.version,
    name: row.name,
    yaml: row.yaml,
    description: row.description,
    notes: row.notes,
    preconditions: row.preconditions,
    expectedResult: row.expected_result,
    priority: row.priority,
    lifecycle: row.lifecycle,
    tags: row.tags,
    referenceUrl: row.reference_url,
    changeNote: row.change_note,
    changedByName: row.changed_by_name,
    createdAt: row.created_at.toISOString(),
  };
}

@Injectable()
export class CasesService {
  constructor(private readonly database: Database) {}

  async list(moduleId?: string): Promise<ITestCase[]> {
    const rows = moduleId
      ? await this.database.query<ICaseRow>(`${SELECT} WHERE c.module_id = $1 ORDER BY c.name`, [
          moduleId,
        ])
      : await this.database.query<ICaseRow>(`${SELECT} ORDER BY m.name, c.name`);
    return rows.map(toCase);
  }

  async get(id: string): Promise<ITestCase> {
    const rows = await this.database.query<ICaseRow>(`${SELECT} WHERE c.id = $1`, [id]);
    if (!rows[0]) {
      throw new NotFoundException("No such test case.");
    }
    return toCase(rows[0]);
  }

  async create(body: ISaveTestCaseBody, user: IUser): Promise<ITestCase> {
    this.requireValid(body.yaml);
    const taken = await this.database.query(
      "SELECT 1 FROM test_cases WHERE module_id = $1 AND name = $2",
      [body.moduleId, body.name],
    );
    if (taken.length > 0) {
      throw new ConflictException("This module already has a test case with this name.");
    }
    const meta = mergeMeta(DEFAULT_META, body);
    const rows = await this.database.query<{ id: string }>(
      `INSERT INTO test_cases (module_id, name, yaml, owner_id, updated_by, description, notes,
         preconditions, expected_result, priority, lifecycle, tags, reference_url)
       VALUES ($1, $2, $3, $4, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id`,
      [
        body.moduleId,
        body.name,
        body.yaml,
        user.id,
        meta.description,
        meta.notes,
        meta.preconditions,
        meta.expectedResult,
        meta.priority,
        meta.lifecycle,
        meta.tags,
        meta.referenceUrl,
      ],
    );
    await this.saveVersion(
      rows[0].id,
      1,
      body.name,
      body.yaml,
      meta,
      body.changeNote ?? "Created",
      user,
    );
    return this.get(rows[0].id);
  }

  async update(id: string, body: ISaveTestCaseBody, user: IUser): Promise<ITestCase> {
    const existing = await this.get(id);
    this.requireOwnerOrAdmin(existing, user);
    this.requireValid(body.yaml);
    const clash = await this.database.query(
      "SELECT 1 FROM test_cases WHERE module_id = $1 AND name = $2 AND id <> $3",
      [body.moduleId, body.name, id],
    );
    if (clash.length > 0) {
      throw new ConflictException("This module already has a test case with this name.");
    }
    const meta = mergeMeta(metaOf(existing), body);
    const changed =
      existing.name !== body.name ||
      existing.moduleId !== body.moduleId ||
      existing.yaml !== body.yaml ||
      JSON.stringify(metaOf(existing)) !== JSON.stringify(meta);
    if (!changed) {
      return existing;
    }
    const version = existing.version + 1;
    await this.database.query(
      `UPDATE test_cases SET module_id = $2, name = $3, yaml = $4, updated_by = $5, updated_at = now(),
         description = $6, notes = $7, preconditions = $8, expected_result = $9, priority = $10,
         lifecycle = $11, tags = $12, reference_url = $13, version = $14
       WHERE id = $1`,
      [
        id,
        body.moduleId,
        body.name,
        body.yaml,
        user.id,
        meta.description,
        meta.notes,
        meta.preconditions,
        meta.expectedResult,
        meta.priority,
        meta.lifecycle,
        meta.tags,
        meta.referenceUrl,
        version,
      ],
    );
    await this.saveVersion(id, version, body.name, body.yaml, meta, body.changeNote ?? "", user);
    return this.get(id);
  }

  /** Every saved version of a case, newest first. */
  async versions(id: string): Promise<ICaseVersion[]> {
    await this.get(id);
    const rows = await this.database.query<IVersionRow>(
      "SELECT * FROM test_case_versions WHERE case_id = $1 ORDER BY version DESC",
      [id],
    );
    return rows.map(toVersion);
  }

  private async saveVersion(
    caseId: string,
    version: number,
    name: string,
    yaml: string,
    meta: IMeta,
    changeNote: string,
    user: IUser,
  ): Promise<void> {
    await this.database.query(
      `INSERT INTO test_case_versions
         (case_id, version, name, yaml, description, notes, preconditions, expected_result,
          priority, lifecycle, tags, reference_url, change_note, changed_by_name)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
      [
        caseId,
        version,
        name,
        yaml,
        meta.description,
        meta.notes,
        meta.preconditions,
        meta.expectedResult,
        meta.priority,
        meta.lifecycle,
        meta.tags,
        meta.referenceUrl,
        changeNote,
        user.name,
      ],
    );
  }

  async remove(id: string, user: IUser): Promise<void> {
    this.requireOwnerOrAdmin(await this.get(id), user);
    await this.database.query("DELETE FROM test_cases WHERE id = $1", [id]);
  }

  private requireValid(yaml: string): void {
    const result = validateTestYaml(yaml);
    if (!result.ok) {
      throw new BadRequestException(result.message ?? "The test is not valid.");
    }
  }

  private requireOwnerOrAdmin(testCase: ITestCase, user: IUser): void {
    if (user.role !== "admin" && testCase.ownerId !== user.id) {
      throw new ForbiddenException("Only the author or an admin can change this test case.");
    }
  }
}
