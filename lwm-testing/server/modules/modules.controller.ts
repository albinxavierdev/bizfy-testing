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
import { createModuleBodySchema, updateModuleBodySchema } from "../../shared/api";
import type { ICreateModuleBody, IModule, IUpdateModuleBody } from "../../shared/api";
import { Access } from "../common/access";
import { ZodBodyPipe } from "../common/zod-body.pipe";
import { actor } from "../core/types";
import type { IAuthedRequest } from "../core/types";
import { ModulesService } from "./modules.service";
import { SnapshotService } from "./snapshot.service";
import type { IPageSnapshot } from "./snapshot.service";

@Controller("api/modules")
export class ModulesController {
  constructor(
    private readonly modules: ModulesService,
    private readonly snapshots: SnapshotService,
  ) {}

  @Get()
  @Access("user")
  async list(@Req() request: IAuthedRequest): Promise<{ modules: IModule[] }> {
    return { modules: await this.modules.list(actor(request)) };
  }

  @Get(":id")
  @Access("user")
  async get(
    @Param("id", ParseUUIDPipe) id: string,
    @Req() request: IAuthedRequest,
  ): Promise<{ module: IModule }> {
    return { module: await this.modules.view(id, actor(request)) };
  }

  /** The live page's accessibility tree: `?path=/inbox`, signed in as the module's account. */
  @Get(":id/snapshot")
  @Access("user")
  snapshot(
    @Param("id", ParseUUIDPipe) id: string,
    @Query("path") path: string | undefined,
  ): Promise<IPageSnapshot> {
    return this.snapshots.snapshot(id, path ?? "/");
  }

  @Post()
  @Access("user")
  async create(
    @Body(new ZodBodyPipe(createModuleBodySchema)) body: ICreateModuleBody,
    @Req() request: IAuthedRequest,
  ): Promise<{ module: IModule }> {
    return { module: await this.modules.create(body, actor(request)) };
  }

  @Post(":id")
  @Access("user")
  @HttpCode(200)
  async update(
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodBodyPipe(updateModuleBodySchema)) body: IUpdateModuleBody,
    @Req() request: IAuthedRequest,
  ): Promise<{ module: IModule }> {
    return { module: await this.modules.update(id, body, actor(request)) };
  }

  @Post(":id/delete")
  @Access("user")
  @HttpCode(200)
  async remove(
    @Param("id", ParseUUIDPipe) id: string,
    @Req() request: IAuthedRequest,
  ): Promise<{ ok: true }> {
    await this.modules.remove(id, actor(request));
    return { ok: true };
  }
}
