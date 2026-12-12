import { BadRequestException, Controller, Get, Query, Req } from "@nestjs/common";
import { auditEventsQuerySchema } from "../../shared/api";
import type { IAuditEventsQuery, IAuditEvent } from "../../shared/api";
import { Access } from "../common/access";
import { actor } from "../core/types";
import type { IAuthedRequest } from "../core/types";
import { AuditEventsService } from "./audit-events.service";

@Controller("api/audit-events")
export class AuditEventsController {
  constructor(private readonly events: AuditEventsService) {}

  @Get()
  @Access("user")
  async list(
    @Query() rawQuery: Record<string, string>,
    @Req() request: IAuthedRequest,
  ): Promise<{ events: IAuditEvent[]; total: number }> {
    const parsed = auditEventsQuerySchema.safeParse(rawQuery);
    if (!parsed.success) {
      throw new BadRequestException("Invalid activity log filters.");
    }
    const query: IAuditEventsQuery = parsed.data;
    return this.events.list(query, actor(request));
  }
}
