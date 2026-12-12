import { Controller, Get } from "@nestjs/common";
import { Access } from "../common/access";

@Controller("api/health")
export class SystemController {
  @Get()
  @Access("open")
  health(): { ok: true } {
    return { ok: true };
  }
}
