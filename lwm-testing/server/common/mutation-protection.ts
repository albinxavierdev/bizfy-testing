import { createHash, randomBytes } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  UnauthorizedException,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { Observable, catchError, of, tap, throwError } from "rxjs";
import type { IAuthedRequest } from "../core/types";
import { Database } from "../core/database";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function hashValue(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

@Injectable()
export class MutationProtection implements NestInterceptor {
  constructor(private readonly database: Database) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    const request = context.switchToHttp().getRequest<IAuthedRequest>();
    const response = context.switchToHttp().getResponse<Response>();
    const startedAt = Date.now();

    if (SAFE_METHODS.has(request.method)) {
      if (!request.machineToken || !request.user || request.path === "/api/machine-tokens/me") {
        return next.handle();
      }
      return next.handle().pipe(
        tap(() => void this.audit(request, request.user, "success", true, Date.now() - startedAt)),
        catchError((error: unknown) => {
          void this.audit(request, request.user, "failed", true, Date.now() - startedAt);
          return throwError(() => error);
        }),
      );
    }

    const bearer =
      typeof request.headers.authorization === "string" &&
      request.headers.authorization.toLowerCase().startsWith("bearer ");
    const destructive = /\/delete(?:\/|$)|\/stop(?:\/|$)/.test(request.path);
    if (bearer && destructive && request.headers["x-confirmation"] !== "confirm") {
      throw new BadRequestException("This destructive action requires X-Confirmation: confirm.");
    }

    if (String(request.headers["x-dry-run"] ?? "").toLowerCase() === "true") {
      const preview = {
        ok: true,
        dryRun: true,
        action: `${request.method} ${request.path}`,
        body: request.body ?? null,
      };
      response.status(200);
      return of(preview);
    }

    const user = request.user;
    const idempotencyKey = request.headers["idempotency-key"];
    const key = typeof idempotencyKey === "string" ? idempotencyKey.trim() : "";

    if (key) {
      if (key.length < 8 || key.length > 200) {
        throw new BadRequestException("Idempotency-Key must contain 8 to 200 characters.");
      }
      if (!user) {
        throw new UnauthorizedException("Sign in first.");
      }

      const operation = `${request.method} ${request.path}`;
      const requestHash = hashValue(JSON.stringify(request.body ?? null));
      const keyHash = hashValue(key);
      const scope = user.id;
      await this.database.query(
        "DELETE FROM idempotency_records WHERE created_at < now() - interval '24 hours'",
      );
      const found = await this.database.query<{
        operation: string;
        request_hash: string;
        status_code: number;
        response_body: string;
      }>(
        "SELECT operation, request_hash, status_code, response_body FROM idempotency_records WHERE key_hash = $1 AND scope = $2",
        [keyHash, scope],
      );
      if (found[0]) {
        if (found[0].operation !== operation || found[0].request_hash !== requestHash) {
          throw new ConflictException(
            "This Idempotency-Key was used for a different operation or request.",
          );
        }
        response.status(found[0].status_code);
        return of(JSON.parse(found[0].response_body) as unknown);
      }

      return next.handle().pipe(
        tap(async (body: unknown) => {
          await this.database.query(
            `INSERT INTO idempotency_records
             (key_hash, scope, operation, request_hash, status_code, response_body)
             VALUES ($1, $2, $3, $4, $5, $6)
             ON CONFLICT (key_hash, scope) DO NOTHING`,
            [keyHash, scope, operation, requestHash, response.statusCode, JSON.stringify(body)],
          );
        }),
        catchError((error: unknown) => {
          void this.audit(request, user, "failed", bearer, Date.now() - startedAt);
          return throwError(() => error);
        }),
      );
    }

    return next.handle().pipe(
      tap(() => {
        void this.audit(request, user, "success", bearer, Date.now() - startedAt);
      }),
      catchError((error: unknown) => {
        void this.audit(request, user, "failed", bearer, Date.now() - startedAt);
        return throwError(() => error);
      }),
    );
  }

  private async audit(
    request: IAuthedRequest,
    user: IAuthedRequest["user"],
    outcome: "success" | "failed",
    bearer: boolean,
    durationMs: number,
  ): Promise<void> {
    if (!user) {
      return;
    }
    const action = `${request.method} ${request.path}`;
    const parts = request.path.split("/").filter(Boolean);
    const resourceType = parts[1] ?? "unknown";
    const resourceId = parts[2]?.includes("-") ? parts[2] : null;
    const requestId =
      typeof request.headers["x-request-id"] === "string"
        ? request.headers["x-request-id"]
        : randomBytes(16).toString("hex");
    await this.database.query(
      `INSERT INTO audit_events
       (actor_type, actor_id, actor_name, machine_token_id, machine_token_name, action,
        resource_type, resource_id, request_id, outcome, source, user_agent, duration_ms)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
      [
        bearer ? "agent" : "human",
        user.id,
        user.name,
        request.machineToken?.id ?? null,
        request.machineToken?.name ?? null,
        action,
        resourceType,
        resourceId,
        requestId,
        outcome,
        bearer ? "API key" : "Web",
        request.get("user-agent")?.slice(0, 300) || null,
        durationMs,
      ],
    );
  }
}
