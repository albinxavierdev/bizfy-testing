import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { ICreateModuleBody, IModule, IUpdateModuleBody, IUser } from "../../shared/api";
import { Database } from "../core/database";
import { Secrets } from "../core/secrets";

export interface IModuleRow {
  id: string;
  slug: string;
  name: string;
  description: string;
  base_url: string;
  server_account: string | null;
  login_email: string | null;
  login_password_enc: string | null;
  login_path: string;
  login_submit: string;
  login_done: string;
  device: string | null;
  expect_timeout_seconds: number | null;
  wait_network_idle: boolean;
  created_by: string | null;
  owner_name: string | null;
  case_count: string;
  passed_count: string;
  failed_count: string;
  never_run_count: string;
  last_run_at: Date | null;
  created_at: Date;
}

// The module's cases, and how each one's latest result stands.
const SELECT = `
  SELECT m.*, u.name AS owner_name,
    (SELECT count(*) FROM test_cases c WHERE c.module_id = m.id) AS case_count,
    (SELECT count(*) FROM test_cases c WHERE c.module_id = m.id AND
      (SELECT r.status FROM case_results r WHERE r.case_id = c.id ORDER BY r.started_at DESC LIMIT 1) = 'passed') AS passed_count,
    (SELECT count(*) FROM test_cases c WHERE c.module_id = m.id AND
      (SELECT r.status FROM case_results r WHERE r.case_id = c.id ORDER BY r.started_at DESC LIMIT 1) IN ('failed', 'flaky')) AS failed_count,
    (SELECT count(*) FROM test_cases c WHERE c.module_id = m.id AND
      NOT EXISTS (SELECT 1 FROM case_results r WHERE r.case_id = c.id)) AS never_run_count,
    (SELECT max(r.started_at) FROM case_results r JOIN test_cases c ON c.id = r.case_id WHERE c.module_id = m.id) AS last_run_at
  FROM modules m LEFT JOIN users u ON u.id = m.created_by`;

/**
 * "Manage" means changing or deleting the MODULE itself (its address, login, settings): its creator
 * or an admin. It does not limit test cases: any member may add a case to any module, edit or
 * delete their own cases, and run anyone's.
 */
export function canManageModule(row: Pick<IModuleRow, "created_by">, user: IUser): boolean {
  return user.role === "admin" || row.created_by === user.id;
}

function toModule(row: IModuleRow, user: IUser): IModule {
  const canManage = canManageModule(row, user);
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    baseUrl: row.base_url,
    hasLogin: row.login_email !== null || row.server_account !== null,
    loginEmail: canManage ? row.login_email : null,
    serverAccount: canManage ? row.server_account : null,
    loginPath: row.login_path,
    loginSubmit: row.login_submit,
    loginDone: row.login_done,
    device: row.device,
    expectTimeoutSeconds: row.expect_timeout_seconds,
    waitNetworkIdle: row.wait_network_idle,
    ownerId: row.created_by,
    ownerName: row.owner_name ?? "Former member",
    canManage,
    caseCount: Number(row.case_count),
    passedCount: Number(row.passed_count),
    failedCount: Number(row.failed_count),
    neverRunCount: Number(row.never_run_count),
    lastRunAt: row.last_run_at?.toISOString() ?? null,
    createdAt: row.created_at.toISOString(),
  };
}

@Injectable()
export class ModulesService {
  constructor(
    private readonly database: Database,
    private readonly secrets: Secrets,
  ) {}

  async list(user: IUser): Promise<IModule[]> {
    const rows = await this.database.query<IModuleRow>(`${SELECT} ORDER BY m.name`);
    return rows.map((row) => toModule(row, user));
  }

  async view(id: string, user: IUser): Promise<IModule> {
    return toModule(await this.row(id), user);
  }

  /** The stored row, with the encrypted password: for the server only, never sent out. */
  async row(id: string): Promise<IModuleRow> {
    const rows = await this.database.query<IModuleRow>(`${SELECT} WHERE m.id = $1`, [id]);
    if (!rows[0]) {
      throw new NotFoundException("No such module.");
    }
    return rows[0];
  }

  async create(body: ICreateModuleBody, user: IUser): Promise<IModule> {
    const taken = await this.database.query("SELECT 1 FROM modules WHERE slug = $1", [body.slug]);
    if (taken.length > 0) {
      throw new ConflictException("A module with this short name already exists.");
    }
    const rows = await this.database.query<{ id: string }>(
      `INSERT INTO modules (slug, name, description, created_by, base_url, login_email, login_password_enc, login_path, login_submit, login_done, device, expect_timeout_seconds, wait_network_idle)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING id`,
      [
        body.slug,
        body.name,
        body.description,
        user.id,
        body.baseUrl.replace(/\/$/, ""),
        body.loginEmail || null,
        body.loginEmail && body.loginPassword ? this.secrets.encrypt(body.loginPassword) : null,
        body.loginPath,
        body.loginSubmit,
        body.loginDone,
        body.device,
        body.expectTimeoutSeconds,
        body.waitNetworkIdle,
      ],
    );
    return this.view(rows[0].id, user);
  }

  async update(id: string, body: IUpdateModuleBody, user: IUser): Promise<IModule> {
    const existing = await this.row(id);
    this.requireManager(existing, user);
    const email = body.loginEmail || null;
    const encrypted =
      email === null
        ? null
        : body.loginPassword
          ? this.secrets.encrypt(body.loginPassword)
          : existing.login_password_enc;
    await this.database.query(
      `UPDATE modules SET name = $2, description = $3, base_url = $4, login_email = $5, login_password_enc = $6,
         login_path = $7, login_submit = $8, login_done = $9, device = $10, expect_timeout_seconds = $11, wait_network_idle = $12,
         server_account = CASE WHEN $5::text IS NULL THEN server_account ELSE NULL END
       WHERE id = $1`,
      [
        id,
        body.name,
        body.description,
        body.baseUrl.replace(/\/$/, ""),
        email,
        encrypted,
        body.loginPath,
        body.loginSubmit,
        body.loginDone,
        body.device,
        body.expectTimeoutSeconds,
        body.waitNetworkIdle,
      ],
    );
    return this.view(id, user);
  }

  async remove(id: string, user: IUser): Promise<void> {
    this.requireManager(await this.row(id), user);
    await this.database.query("DELETE FROM modules WHERE id = $1", [id]);
  }

  /** The login password, decrypted for one run: only the run's child process gets it. */
  password(row: IModuleRow): string | null {
    return row.login_password_enc === null ? null : this.secrets.decrypt(row.login_password_enc);
  }

  private requireManager(row: IModuleRow, user: IUser): void {
    if (!canManageModule(row, user)) {
      throw new ForbiddenException("Only the module's creator or an admin can change it.");
    }
  }
}
