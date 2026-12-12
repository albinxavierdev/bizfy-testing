import { Controller, Get, Req } from "@nestjs/common";
import type { IDashboard } from "../../shared/api";
import { Access } from "../common/access";
import { actor } from "../core/types";
import type { IAuthedRequest } from "../core/types";
import { DashboardService } from "./dashboard.service";

@Controller("api/dashboard")
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get()
  @Access("user")
  summary(@Req() request: IAuthedRequest): Promise<IDashboard> {
    return this.dashboard.summary(actor(request));
  }
}
