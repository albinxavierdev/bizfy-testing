import {
  BadRequestException,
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
import { aiDraftBodySchema, saveTestCaseBodySchema, validateBodySchema } from "../../shared/api";
import type {
  IAiDraftBody,
  ICaseVersion,
  ISaveTestCaseBody,
  ITestCase,
  IValidateBody,
} from "../../shared/api";
import { Access } from "../common/access";
import { ZodBodyPipe } from "../common/zod-body.pipe";
import { actor } from "../core/types";
import type { IAuthedRequest } from "../core/types";
import { ModulesService } from "../modules/modules.service";
import { SnapshotService } from "../modules/snapshot.service";
import { AiDraftService } from "./ai-draft.service";
import { CasesService } from "./cases.service";
import { buildYamlReference } from "./reference";
import type { IYamlReference } from "./reference";
import { liveCheck } from "./live-validate";
import type { ILiveCheck } from "./live-validate";
import { parseSuite, validateTestYaml } from "./validate";
import type { IValidation } from "./validate";

@Controller("api/cases")
export class CasesController {
  constructor(
    private readonly cases: CasesService,
    private readonly aiDraftService: AiDraftService,
    private readonly modules: ModulesService,
    private readonly snapshots: SnapshotService,
  ) {}

  @Get()
  @Access("user")
  async list(@Query("moduleId") moduleId?: string): Promise<{ cases: ITestCase[] }> {
    return { cases: await this.cases.list(moduleId) };
  }

  /** The steps, target keys and examples of the YAML format, from the engine's own registry. */
  @Get("reference")
  @Access("user")
  reference(): IYamlReference {
    return buildYamlReference();
  }

  @Post("validate")
  @Access("user")
  @HttpCode(200)
  async validate(
    @Body(new ZodBodyPipe(validateBodySchema)) body: IValidateBody,
    @Query("live") live?: string,
  ): Promise<IValidation & { live?: ILiveCheck }> {
    const syntax = validateTestYaml(body.yaml);
    if (live !== "1" || !syntax.ok) {
      return syntax;
    }
    if (body.moduleId === undefined) {
      throw new BadRequestException('live=1 needs a "moduleId" in the body.');
    }
    // Looks targets up on the module's real page (signed in as its account); nothing is clicked.
    const suite = parseSuite(body.yaml);
    const check = await this.snapshots.withSession(body.moduleId, (session) =>
      liveCheck(session, suite),
    );
    if (check.problems.length === 0) {
      return { ...syntax, live: check };
    }
    const message = check.problems
      .map((problem) => `line ${problem.line ?? "?"} (${problem.test}): ${problem.problem}`)
      .join("\n");
    return { ...syntax, ok: false, message, live: check };
  }

  @Post("ai/draft")
  @Access("user")
  async aiDraft(
    @Body(new ZodBodyPipe(aiDraftBodySchema)) body: IAiDraftBody,
  ): Promise<{ yaml: string; validation: IValidation }> {
    const module = await this.modules.row(body.moduleId);
    return this.aiDraftService.draft(body.prompt, module.name, module.base_url);
  }

  @Get(":id")
  @Access("user")
  async get(@Param("id", ParseUUIDPipe) id: string): Promise<{ case: ITestCase }> {
    return { case: await this.cases.get(id) };
  }

  @Get(":id/versions")
  @Access("user")
  async versions(@Param("id", ParseUUIDPipe) id: string): Promise<{ versions: ICaseVersion[] }> {
    return { versions: await this.cases.versions(id) };
  }

  @Post()
  @Access("user")
  async create(
    @Body(new ZodBodyPipe(saveTestCaseBodySchema)) body: ISaveTestCaseBody,
    @Req() request: IAuthedRequest,
  ): Promise<{ case: ITestCase }> {
    return { case: await this.cases.create(body, actor(request)) };
  }

  @Post(":id")
  @Access("user")
  @HttpCode(200)
  async update(
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodBodyPipe(saveTestCaseBodySchema)) body: ISaveTestCaseBody,
    @Req() request: IAuthedRequest,
  ): Promise<{ case: ITestCase }> {
    return { case: await this.cases.update(id, body, actor(request)) };
  }

  @Post(":id/delete")
  @Access("user")
  @HttpCode(200)
  async remove(
    @Param("id", ParseUUIDPipe) id: string,
    @Req() request: IAuthedRequest,
  ): Promise<{ ok: true }> {
    await this.cases.remove(id, actor(request));
    return { ok: true };
  }
}
