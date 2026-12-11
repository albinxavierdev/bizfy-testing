import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import type { ICreateUserBody, IUser } from "../../shared/api";
import { hashPassword } from "../auth/passwords";
import { Database } from "../core/database";
import { toUser } from "../core/types";
import type { IUserRow } from "../core/types";

@Injectable()
export class UsersService {
  constructor(private readonly database: Database) {}

  async list(): Promise<IUser[]> {
    const rows = await this.database.query<IUserRow>("SELECT * FROM users ORDER BY created_at");
    return rows.map(toUser);
  }

  /** Accounts made through the API are always team members: the one admin comes from the environment. */
  async create(body: ICreateUserBody): Promise<IUser> {
    return this.insert(body, "user");
  }

  private async insert(body: ICreateUserBody, role: IUser["role"]): Promise<IUser> {
    const existing = await this.database.query("SELECT 1 FROM users WHERE email = $1", [
      body.email,
    ]);
    if (existing.length > 0) {
      throw new ConflictException("An account with this email already exists.");
    }
    const rows = await this.database.query<IUserRow>(
      "INSERT INTO users (email, name, password_hash, role) VALUES ($1, $2, $3, $4) RETURNING *",
      [body.email, body.name, await hashPassword(body.password), role],
    );
    return toUser(rows[0]);
  }

  async setDisabled(id: string, disabled: boolean): Promise<IUser> {
    const rows = await this.database.query<IUserRow>(
      "UPDATE users SET disabled = $2 WHERE id = $1 RETURNING *",
      [id, disabled],
    );
    if (!rows[0]) {
      throw new NotFoundException("No such account.");
    }
    if (disabled) {
      await this.database.query("DELETE FROM sessions WHERE user_id = $1", [id]);
    }
    return toUser(rows[0]);
  }

  /** Creates the first admin from the environment when no account exists yet. */
  async seedAdmin(email: string | undefined, password: string | undefined): Promise<boolean> {
    const count = await this.database.query<{ total: string }>(
      "SELECT count(*) AS total FROM users",
    );
    if (Number(count[0].total) > 0 || !email || !password) {
      return false;
    }
    await this.insert({ email: email.toLowerCase(), name: "Admin", password }, "admin");
    return true;
  }
}
