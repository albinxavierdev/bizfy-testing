import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { loginBodySchema } from "../../shared/api";
import type { ILoginBody } from "../../shared/api";
import { Access, readCookie } from "../common/access";
import type { IAuthedRequest } from "../core/types";
import { ZodBodyPipe } from "../common/zod-body.pipe";
import { AuthService, SESSION_COOKIE, TooManyAttemptsError } from "./auth.service";

@Controller("api/auth")
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post("login")
  @Access("open")
  @HttpCode(200)
  async login(
    @Body(new ZodBodyPipe(loginBodySchema)) body: ILoginBody,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ user: unknown }> {
    let token: string | undefined;
    try {
      token = await this.auth.login(body.email, body.password, request.ip ?? "unknown");
    } catch (error) {
      if (error instanceof TooManyAttemptsError) {
        throw new HttpException(error.message, 429);
      }
      throw error;
    }
    if (!token) {
      throw new UnauthorizedException("Wrong email or password.");
    }
    const user = await this.auth.userForToken(token);
    response.cookie(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: request.secure,
      path: "/",
      maxAge: this.auth.sessionMaxAgeSeconds() * 1000,
    });
    return { user };
  }

  @Post("logout")
  @Access("open")
  @HttpCode(200)
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ ok: true }> {
    const token = readCookie(request, SESSION_COOKIE);
    if (token) {
      await this.auth.logout(token);
    }
    response.clearCookie(SESSION_COOKIE, { path: "/" });
    return { ok: true };
  }

  @Get("me")
  @Access("user")
  me(@Req() request: IAuthedRequest): { user: unknown } {
    return { user: request.user };
  }
}
