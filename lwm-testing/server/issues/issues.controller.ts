import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from "@nestjs/common";
import {
  createIssueBodySchema,
  issueNoteBodySchema,
  issuesQuerySchema,
  retestIssueBodySchema,
} from "../../shared/api";
import type {
  ICreateIssueBody,
  IIssue,
  IIssueEvent,
  IIssueNoteBody,
  IIssuesQuery,
  IRetestIssueBody,
} from "../../shared/api";
import { Access } from "../common/access";
import { ZodBodyPipe } from "../common/zod-body.pipe";
import { actor } from "../core/types";
import type { IAuthedRequest } from "../core/types";
import { IssuesService } from "./issues.service";
import type { TActorKind } from "./issues.service";

type TIssueAnswer = { issue: IIssue; events: IIssueEvent[] };

function kindOf(request: IAuthedRequest): TActorKind {
  return request.machineToken ? "agent" : "human";
}

/**
 * Open issues. Any member reports, comments, retests and reopens; only an admin marks one fixed.
 * Every change keeps a timeline entry, so the history of an issue is never lost.
 */
@Controller("api/issues")
export class IssuesController {
  constructor(private readonly issues: IssuesService) {}

  @Get()
  @Access("user")
  async list(
    @Query(new ZodBodyPipe(issuesQuerySchema)) query: IIssuesQuery,
  ): Promise<{ issues: IIssue[]; counts: { open: number; fixed: number; closed: number } }> {
    return this.issues.list(query);
  }

  @Get(":id")
  @Access("user")
  async get(@Param("id", ParseUUIDPipe) id: string): Promise<TIssueAnswer> {
    return this.issues.get(id);
  }

  @Post()
  @Access("user")
  async create(
    @Body(new ZodBodyPipe(createIssueBodySchema)) body: ICreateIssueBody,
    @Req() request: IAuthedRequest,
  ): Promise<TIssueAnswer> {
    return this.issues.create(body, actor(request), kindOf(request));
  }

  @Post(":id/comment")
  @Access("user")
  @HttpCode(200)
  async comment(
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodBodyPipe(issueNoteBodySchema)) body: IIssueNoteBody,
    @Req() request: IAuthedRequest,
  ): Promise<TIssueAnswer> {
    await this.issues.comment(id, body.note, actor(request), kindOf(request));
    return this.issues.get(id);
  }

  @Post(":id/fix")
  @Access("admin")
  @HttpCode(200)
  async fix(
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodBodyPipe(issueNoteBodySchema)) body: IIssueNoteBody,
    @Req() request: IAuthedRequest,
  ): Promise<TIssueAnswer> {
    await this.issues.fix(id, body.note, actor(request), kindOf(request));
    return this.issues.get(id);
  }

  @Post(":id/retest")
  @Access("user")
  @HttpCode(200)
  async retest(
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodBodyPipe(retestIssueBodySchema)) body: IRetestIssueBody,
    @Req() request: IAuthedRequest,
  ): Promise<TIssueAnswer> {
    await this.issues.retest(id, body, actor(request), kindOf(request));
    return this.issues.get(id);
  }

  @Post(":id/reopen")
  @Access("user")
  @HttpCode(200)
  async reopen(
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodBodyPipe(issueNoteBodySchema)) body: IIssueNoteBody,
    @Req() request: IAuthedRequest,
  ): Promise<TIssueAnswer> {
    await this.issues.reopen(id, body.note, actor(request), kindOf(request));
    return this.issues.get(id);
  }
}
