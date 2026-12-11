import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Req,
} from "@nestjs/common";
import type { IAuthedRequest } from "../core/types";
import { createUserBodySchema } from "../../shared/api";
import type { ICreateUserBody, IUser } from "../../shared/api";
import { Access } from "../common/access";
import { ZodBodyPipe } from "../common/zod-body.pipe";
import { UsersService } from "./users.service";

@Controller("api/users")
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @Access("admin")
  async list(): Promise<{ users: IUser[] }> {
    return { users: await this.users.list() };
  }

  @Post()
  @Access("admin")
  async create(
    @Body(new ZodBodyPipe(createUserBodySchema)) body: ICreateUserBody,
  ): Promise<{ user: IUser }> {
    return { user: await this.users.create(body) };
  }

  @Post(":id/disable")
  @Access("admin")
  @HttpCode(200)
  async disable(@Param("id") id: string, @Req() request: IAuthedRequest): Promise<{ user: IUser }> {
    if (request.user?.id === id) {
      throw new BadRequestException("You cannot disable your own account.");
    }
    return { user: await this.users.setDisabled(id, true) };
  }

  @Post(":id/enable")
  @Access("admin")
  @HttpCode(200)
  async enable(@Param("id") id: string): Promise<{ user: IUser }> {
    return { user: await this.users.setDisabled(id, false) };
  }
}
