import { Controller, Get, Inject } from "@nestjs/common";
import { Access } from "../common/access";
import type { IConfig } from "../config";
import { CONFIG } from "../core/tokens";

@Controller("api/integrations")
export class IntegrationsController {
  constructor(@Inject(CONFIG) private readonly config: IConfig) {}

  @Get("mcp")
  @Access("user")
  mcp(): { url: string | null } {
    return { url: this.config.mcpServerUrl ?? null };
  }
}
