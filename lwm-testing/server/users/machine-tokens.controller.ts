import { Body, Controller, Get, HttpCode, Param, Post, Req } from "@nestjs/common";
import { createMachineTokenBodySchema } from "../../shared/api";
import type { ICreateMachineTokenBody, IMachineToken } from "../../shared/api";
import { Access } from "../common/access";
import { ZodBodyPipe } from "../common/zod-body.pipe";
import { MachineTokensService } from "../auth/machine-tokens.service";
import { actor } from "../core/types";
import type { IAuthedRequest } from "../core/types";

@Controller("api/machine-tokens")
export class MachineTokensController {
  constructor(private readonly tokens: MachineTokensService) {}

  @Get()
  @Access("user")
  async list(@Req() request: IAuthedRequest): Promise<{ tokens: IMachineToken[] }> {
    return { tokens: await this.tokens.list(actor(request)) };
  }

  @Get("me")
  @Access("user")
  identity(@Req() request: IAuthedRequest) {
    const user = actor(request);
    const machineToken = request.machineToken;
    if (!machineToken) {
      throw new Error("This endpoint requires a machine API key.");
    }
    return {
      token: {
        id: machineToken.id,
        name: machineToken.name,
        userId: user.id,
        userName: user.name,
        role: user.role,
        scopes: machineToken.scopes,
      },
    };
  }

  @Post()
  @Access("user")
  async create(
    @Body(new ZodBodyPipe(createMachineTokenBodySchema)) body: ICreateMachineTokenBody,
    @Req() request: IAuthedRequest,
  ) {
    return this.tokens.create(body, actor(request));
  }

  @Post(":id/revoke")
  @Access("user")
  @HttpCode(200)
  async revoke(
    @Param("id") id: string,
    @Req() request: IAuthedRequest,
  ): Promise<{ token: IMachineToken }> {
    return { token: await this.tokens.revoke(id, actor(request)) };
  }
}
