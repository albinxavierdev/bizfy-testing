import { createHash, randomBytes } from "node:crypto";
import { Injectable } from "@nestjs/common";
import type { IUser } from "../../shared/api";
import { Database } from "../core/database";
import { toUser } from "../core/types";
import type { IUserRow } from "../core/types";
import { verifyPassword } from "./passwords";

export const SESSION_COOKIE = "lwm_session";
const SESSION_DAYS = 7;
const MAX_FAILURES = 10;
const FAILURE_WINDOW_MS = 15 * 60 * 1000;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

@Injectable()
export class AuthService {
  private readonly failures = new Map<string, number[]>();

  constructor(private readonly database: Database) {}

  /** Returns a session token, or undefined when the email or password is wrong. */
  async login(email: string, password: string, clientKey: string): Promise<string | undefined> {
    const attemptKey = `${clientKey}|${email}`;
    if (this.recentFailures(attemptKey) >= MAX_FAILURES) {
      throw new TooManyAttemptsError();
    }
    const rows = await this.database.query<IUserRow>("SELECT * FROM users WHERE email = $1", [
      email,
    ]);
    const row = rows[0];
    // Compare against a dummy hash when the user does not exist, so timing says nothing.
    const stored = row?.password_hash ?? "00:00";
    const valid = await verifyPassword(password, stored);
    if (!row || !valid || row.disabled) {
      this.failures.set(attemptKey, [...this.failuresIn(attemptKey), Date.now()]);
      return undefined;
    }
    this.failures.delete(attemptKey);
    const token = randomBytes(32).toString("base64url");
    await this.database.query(
      "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + ($3 || ' days')::interval)",
      [hashToken(token), row.id, String(SESSION_DAYS)],
    );
    return token;
  }

  async logout(token: string): Promise<void> {
    await this.database.query("DELETE FROM sessions WHERE token_hash = $1", [hashToken(token)]);
  }

  async userForToken(token: string): Promise<IUser | undefined> {
    const rows = await this.database.query<IUserRow>(
      `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1 AND s.expires_at > now() AND NOT u.disabled`,
      [hashToken(token)],
    );
    return rows[0] ? toUser(rows[0]) : undefined;
  }

  sessionMaxAgeSeconds(): number {
    return SESSION_DAYS * 24 * 60 * 60;
  }

  private failuresIn(attemptKey: string): number[] {
    const cutoff = Date.now() - FAILURE_WINDOW_MS;
    return (this.failures.get(attemptKey) ?? []).filter((time) => time > cutoff);
  }

  private recentFailures(attemptKey: string): number {
    return this.failuresIn(attemptKey).length;
  }
}

export class TooManyAttemptsError extends Error {
  constructor() {
    super("Too many failed sign-ins. Try again in a few minutes.");
  }
}
