import {
  Body,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
  Res,
} from "@nestjs/common";
import type { Response } from "express";
import { startRunBodySchema } from "../../shared/api";
import type { IRunRecord, IStartRunBody } from "../../shared/api";
import type { IRunState } from "../../shared/types";
import { Access } from "../common/access";
import { ZodBodyPipe } from "../common/zod-body.pipe";
import type { IAuthedRequest } from "../core/types";
import { RunsService } from "./runs.service";
import { summarizeRun } from "./summary";
import type { IRunSummary } from "./summary";

@Controller("api/runs")
export class RunsController {
  constructor(private readonly runs: RunsService) {}

  @Get()
  @Access("user")
  async list(): Promise<{ runs: IRunRecord[] }> {
    return { runs: await this.runs.list() };
  }

  @Post()
  @Access("user")
  async start(
    @Body(new ZodBodyPipe(startRunBodySchema)) body: IStartRunBody,
    @Req() request: IAuthedRequest,
  ): Promise<{ run: IRunRecord }> {
    if (!request.user) {
      throw new Error("A route with user access has no user.");
    }
    return { run: await this.runs.start(body, request.user) };
  }

  @Get(":id")
  @Access("user")
  async get(
    @Param("id") id: string,
    @Query("summary") summary?: string,
    @Query("wait") wait?: string,
  ): Promise<{ run: IRunRecord; state: IRunState } | IRunSummary> {
    // ?wait=60: hold the answer until the run ends or that many seconds pass (at most 120).
    const run = await this.runs.waitUntilEnded(id, Number(wait) || 0);
    if (summary === "1") {
      return summarizeRun(run, this.runs.state(id));
    }
    return { run, state: this.runs.state(id) };
  }

  @Post(":id/stop")
  @Access("user")
  @HttpCode(200)
  stop(@Param("id") id: string): { ok: true } {
    this.runs.stop(id);
    return { ok: true };
  }

  /** A step screenshot: `?path=shots/<file>.png`. Nothing else of a run's folder is served. */
  @Get(":id/shot")
  @Access("user")
  shot(
    @Param("id") id: string,
    @Query("path") path: string | undefined,
    @Res() response: Response,
  ): void {
    const file = path ? this.runs.shotPath(id, path) : undefined;
    if (!file) {
      throw new NotFoundException("No such screenshot.");
    }
    response.setHeader("Cache-Control", "no-store");
    response.sendFile(file);
  }
}
