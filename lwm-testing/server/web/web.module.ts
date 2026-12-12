import { Controller, Get, Inject, Module, NotFoundException, Res } from "@nestjs/common";
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Response } from "express";
import { Access } from "../common/access";
import type { IConfig } from "../config";
import { CONFIG } from "../core/tokens";

/** Serves the built web app (`pnpm web:build`); in development Vite serves it. Registered last: it answers the GETs nothing else does. */
@Controller()
class WebController {
  constructor(@Inject(CONFIG) private readonly config: IConfig) {}

  @Get("*path")
  @Access("open")
  page(@Res() response: Response): void {
    const index = join(this.config.webDist, "index.html");
    if (!existsSync(index)) {
      throw new NotFoundException("The web app is not built. Run pnpm web:build, or use pnpm dev.");
    }
    response.sendFile(index);
  }
}

@Module({ controllers: [WebController] })
export class WebModule {}
