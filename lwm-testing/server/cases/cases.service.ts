import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { parse } from "yaml";
import type { ISaveTestCaseBody, ITestCase, IUser, TCaseResultStatus } from "../../shared/api";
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
}

// One row per case: its author, who last changed it, its latest result and its recent results.
const SELECT = `SELECT c.id, c.module_id, m.name AS module_name, c.name, c.yaml, c.owner_id,
    u.name AS owner_name, e.name AS updated_by_name, c.created_at, c.updated_at,
    l.run_id AS last_run_id, l.status AS last_status, l.ms AS last_ms,
    l.started_at AS last_started_at, l.started_by_name AS last_started_by,
    (SELECT array_agg(h.status ORDER BY h.started_at) FROM
      (SELECT status, started_at FROM case_results WHERE case_id = c.id ORDER BY started_at DESC LIMIT 10) h) AS history,
    EXISTS (SELECT 1 FROM runs r WHERE r.status = 'running' AND (r.case_id = c.id OR (r.case_id IS NULL AND r.module_id = c.module_id))) AS running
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
    const rows = await this.database.query<{ id: string }>(
      "INSERT INTO test_cases (module_id, name, yaml, owner_id, updated_by) VALUES ($1, $2, $3, $4, $4) RETURNING id",
      [body.moduleId, body.name, body.yaml, user.id],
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
    await this.database.query(
      "UPDATE test_cases SET module_id = $2, name = $3, yaml = $4, updated_by = $5, updated_at = now() WHERE id = $1",
      [id, body.moduleId, body.name, body.yaml, user.id],
    );
    return this.get(id);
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
