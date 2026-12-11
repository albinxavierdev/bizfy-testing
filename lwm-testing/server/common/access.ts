import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  SetMetadata,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import { roleAllows } from "../../shared/access";
import type { TAccess } from "../../shared/access";
import type { TMachineTokenScope } from "../../shared/api";
import { AuthService, SESSION_COOKIE } from "../auth/auth.service";
import { MachineTokensService } from "../auth/machine-tokens.service";
import type { IAuthedRequest } from "../core/types";

const ACCESS_KEY = "access";

/** Every route declares its access; a route that does not is refused. */
export const Access = (level: TAccess): MethodDecorator => SetMetadata(ACCESS_KEY, level);

export function readCookie(request: Request, name: string): string | undefined {
  for (const part of (request.headers.cookie ?? "").split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) {
      return decodeURIComponent(rest.join("="));
    }
  }
  return undefined;
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function requiredMachineTokenScope(method: string, path: string): TMachineTokenScope | undefined {
  if (path === "/api/modules" || path.startsWith("/api/modules/")) {
    if (path.endsWith("/delete")) {
      return "modules:delete";
    }
    return method === "GET" ? "modules:read" : "modules:write";
  }
  if (path === "/api/cases" || path.startsWith("/api/cases/")) {
    if (method === "GET" || path === "/api/cases/validate") {
      return "cases:read";
    }
    if (path.endsWith("/delete")) {
      return "cases:delete";
    }
    return "cases:write";
  }
  if (path === "/api/runs" || path.startsWith("/api/runs/")) {
    if (method === "GET") {
      return "runs:read";
    }
    if (path.endsWith("/stop")) {
      return "runs:stop";
    }
    if (method === "POST" && path === "/api/runs") {
      return "runs:start";
    }
  }
  if (path === "/api/issues" || path.startsWith("/api/issues/")) {
    if (method === "GET") {
      return "issues:read";
    }
    return path.endsWith("/fix") ? "issues:resolve" : "issues:write";
  }
  return undefined;
}

@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
    private readonly machineTokens: MachineTokensService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const level = this.reflector.get<TAccess | undefined>(ACCESS_KEY, context.getHandler());
    if (!level) {
      throw new InternalServerErrorException("This route declares no access.");
    }
    const request = context.switchToHttp().getRequest<IAuthedRequest>();
    const authorization = request.headers.authorization;
    const bearer = authorization?.toLowerCase().startsWith("bearer ")
      ? authorization.slice(7).trim()
      : undefined;
    const identityCheck = request.method === "GET" && request.path === "/api/machine-tokens/me";
    const machineIdentity = bearer
      ? await this.machineTokens.identityForSecret(bearer, !identityCheck)
      : undefined;
    if (!bearer) {
      this.checkOrigin(request);
    }
    const cookieToken = readCookie(request, SESSION_COOKIE);
    const user =
      machineIdentity?.user ??
      (cookieToken ? await this.auth.userForToken(cookieToken) : undefined);
    if (user) {
      request.user = user;
    }
    if (machineIdentity) {
      request.machineToken = machineIdentity.machineToken;
    }
    if (level === "open") {
      return true;
    }
    if (!user) {
      throw new UnauthorizedException("Sign in first.");
    }
    if (!roleAllows(user.role, level)) {
      throw new ForbiddenException("Your role cannot do this.");
    }
    if (machineIdentity) {
      const requiredScope = requiredMachineTokenScope(request.method, request.path);
      if (
        !identityCheck &&
        (!requiredScope || !machineIdentity.machineToken.scopes.includes(requiredScope))
      ) {
        throw new ForbiddenException("This API key does not allow this action.");
      }
    }
    return true;
  }

  /** A change must come from this site: the Origin, when sent, has to be the Host. */
  private checkOrigin(request: Request): void {
    if (SAFE_METHODS.has(request.method)) {
      return;
    }
    const origin = request.headers.origin;
    if (origin && new URL(origin).host !== request.headers.host) {
      throw new ForbiddenException("Wrong origin.");
    }
  }
}
