import { createHash, randomBytes } from "node:crypto";
import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import type {
  ICreateMachineTokenBody,
  IMachineToken,
  TMachineTokenScope,
  IUser,
} from "../../shared/api";
import { Database } from "../core/database";
import { toUser } from "../core/types";
import type { IUserRow } from "../core/types";

interface IMachineTokenRow {
  id: string;
  name: string;
  token_hash: string;
  user_id: string;
  user_name: string;
  role: IUser["role"];
  expires_at: Date | null;
  revoked_at: Date | null;
  last_used_at: Date | null;
  use_count: string | number;
  scopes: TMachineTokenScope[];
  created_at: Date;
}

function hashSecret(secret: string): string {
  return createHash("sha256").update(secret).digest("hex");
}

function toMachineToken(row: IMachineTokenRow): IMachineToken {
  return {
    id: row.id,
    name: row.name,
    userId: row.user_id,
    userName: row.user_name,
    role: row.role,
    expiresAt: row.expires_at?.toISOString() ?? null,
    revokedAt: row.revoked_at?.toISOString() ?? null,
    lastUsedAt: row.last_used_at?.toISOString() ?? null,
    useCount: Number(row.use_count),
    scopes: row.scopes,
    createdAt: row.created_at.toISOString(),
  };
}

@Injectable()
export class MachineTokensService {
  constructor(private readonly database: Database) {}

  async create(
    body: ICreateMachineTokenBody,
    actor: IUser,
  ): Promise<{ token: IMachineToken; secret: string }> {
    const userId = body.userId ?? actor.id;
    if (userId !== actor.id && actor.role !== "admin") {
      throw new ForbiddenException("You can only create your own API keys.");
    }
    const users = await this.database.query<IUserRow>("SELECT * FROM users WHERE id = $1", [
      userId,
    ]);
    if (!users[0] || users[0].disabled) {
      throw new NotFoundException("No such enabled account.");
    }
    const secret = `lwm_${randomBytes(32).toString("base64url")}`;
    const expiresAt = body.expiresInDays
      ? new Date(Date.now() + body.expiresInDays * 24 * 60 * 60 * 1000)
      : null;
    const rows = await this.database.query<IMachineTokenRow>(
      `INSERT INTO machine_tokens (name, token_hash, user_id, expires_at, scopes)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, name, token_hash, user_id,
         (SELECT name FROM users WHERE id = $3) AS user_name,
         (SELECT role FROM users WHERE id = $3) AS role,
         expires_at, revoked_at, last_used_at, use_count, scopes, created_at`,
      [body.name, hashSecret(secret), userId, expiresAt, body.scopes],
    );
    return { token: toMachineToken(rows[0]), secret };
  }

  async list(actor: IUser): Promise<IMachineToken[]> {
    const rows = await this.database.query<IMachineTokenRow>(
      `SELECT t.*, u.name AS user_name, u.role
       FROM machine_tokens t JOIN users u ON u.id = t.user_id
       WHERE $1 = 'admin' OR t.user_id = $2
       ORDER BY t.created_at DESC`,
      [actor.role, actor.id],
    );
    return rows.map(toMachineToken);
  }

  async revoke(id: string, actor: IUser): Promise<IMachineToken> {
    const updated = await this.database.query<{ id: string }>(
      `UPDATE machine_tokens SET revoked_at = COALESCE(revoked_at, now())
       WHERE id = $1 AND ($2 = 'admin' OR user_id = $3) RETURNING id`,
      [id, actor.role, actor.id],
    );
    if (!updated[0]) {
      throw new NotFoundException("No such machine token.");
    }
    const rows = await this.database.query<IMachineTokenRow>(
      `SELECT t.*, u.name AS user_name, u.role
       FROM machine_tokens t JOIN users u ON u.id = t.user_id
       WHERE t.id = $1`,
      [id],
    );
    if (!rows[0]) {
      throw new NotFoundException("No such machine token.");
    }
    return toMachineToken(rows[0]);
  }

  async identityForSecret(
    secret: string,
    recordUsage = true,
  ): Promise<
    | {
        user: IUser;
        machineToken: { id: string; name: string; scopes: TMachineTokenScope[] };
      }
    | undefined
  > {
    const rows = await this.database.query<
      IUserRow & {
        token_id: string;
        token_name: string;
        scopes: TMachineTokenScope[];
      }
    >(
      `SELECT u.*, t.id AS token_id, t.name AS token_name, t.scopes
       FROM machine_tokens t JOIN users u ON u.id = t.user_id
       WHERE t.token_hash = $1
         AND t.revoked_at IS NULL
         AND (t.expires_at IS NULL OR t.expires_at > now())
         AND u.disabled = false`,
      [hashSecret(secret)],
    );
    if (!rows[0]) {
      return undefined;
    }
    if (recordUsage) {
      await this.database.query(
        `UPDATE machine_tokens SET last_used_at = now(), use_count = use_count + 1
         WHERE id = $1 AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > now())`,
        [rows[0].token_id],
      );
    }
    return {
      user: toUser(rows[0]),
      machineToken: { id: rows[0].token_id, name: rows[0].token_name, scopes: rows[0].scopes },
    };
  }
}
