import { Injectable } from "@nestjs/common";
import type { IAuditEvent, IAuditEventsQuery, IUser, TRole } from "../../shared/api";
import { Database } from "../core/database";

interface IAuditEventRow {
  id: string;
  actor_type: IAuditEvent["actorType"];
  actor_id: string | null;
  actor_name: string;
  actor_email: string | null;
  actor_role: TRole | null;
  machine_token_name: string | null;
  action: string;
  resource_type: string;
  resource_id: string | null;
  request_id: string | null;
  outcome: IAuditEvent["outcome"];
  source: string | null;
  user_agent: string | null;
  duration_ms: number;
  created_at: Date;
}

function toAuditEvent(row: IAuditEventRow): IAuditEvent {
  return {
    id: row.id,
    actorType: row.actor_type,
    actorId: row.actor_id,
    actorName: row.actor_name,
    actorEmail: row.actor_email,
    actorRole: row.actor_role,
    machineTokenName: row.machine_token_name,
    action: row.action,
    resourceType: row.resource_type,
    resourceId: row.resource_id,
    requestId: row.request_id,
    outcome: row.outcome,
    source: row.source,
    userAgent: row.user_agent,
    durationMs: row.duration_ms,
    createdAt: row.created_at.toISOString(),
  };
}

@Injectable()
export class AuditEventsService {
  constructor(private readonly database: Database) {}

  async list(
    query: IAuditEventsQuery,
    actor: IUser,
  ): Promise<{ events: IAuditEvent[]; total: number }> {
    const conditions: string[] = [];
    const values: unknown[] = [];

    if (actor.role !== "admin") {
      values.push(actor.id);
      conditions.push(`e.actor_id = $${values.length}`);
    } else if (query.actorId) {
      values.push(query.actorId);
      conditions.push(`e.actor_id = $${values.length}`);
    }
    if (query.outcome) {
      values.push(query.outcome);
      conditions.push(`e.outcome = $${values.length}`);
    }
    if (query.search) {
      values.push(`%${query.search}%`);
      conditions.push(
        `(e.actor_name ILIKE $${values.length} OR e.machine_token_name ILIKE $${values.length}
          OR u.email ILIKE $${values.length} OR e.action ILIKE $${values.length}
          OR e.resource_type ILIKE $${values.length}
          OR COALESCE(e.resource_id, '') ILIKE $${values.length})`,
      );
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const listValues = [...values, query.limit, query.offset];
    const rows = await this.database.query<IAuditEventRow>(
      `SELECT e.id, e.actor_type, e.actor_id, e.actor_name, u.email AS actor_email,
              u.role AS actor_role, e.machine_token_name, e.action, e.resource_type,
              e.resource_id, e.request_id, e.outcome, e.source, e.user_agent,
              e.duration_ms, e.created_at
             FROM audit_events e LEFT JOIN users u ON u.id = e.actor_id ${where}
             ORDER BY e.created_at DESC
             LIMIT $${listValues.length - 1} OFFSET $${listValues.length}`,
      listValues,
    );
    const counts = await this.database.query<{ total: string | number }>(
      `SELECT count(*) AS total FROM audit_events e LEFT JOIN users u ON u.id = e.actor_id ${where}`,
      values,
    );
    return { events: rows.map(toAuditEvent), total: Number(counts[0]?.total ?? 0) };
  }
}
