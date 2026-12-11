import { createHash, randomUUID } from "node:crypto";
import type { TMcpScope } from "../config.js";

export interface IClientIdentity {
  machineToken: string;
  scopes: readonly TMcpScope[];
}

export type TClientIdentityResolver = () => IClientIdentity;

export interface IApiError {
  error: string;
}

export class LwmTestingApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "LwmTestingApiError";
  }
}

export class LwmTestingClient {
  constructor(
    private readonly apiUrl: string,
    private readonly resolveIdentity: TClientIdentityResolver,
  ) {}

  async get<T>(path: string, scope: TMcpScope): Promise<T> {
    return this.request<T>("GET", path, scope);
  }

  async post<T>(path: string, body: unknown, scope: TMcpScope, options?: {
    dryRun?: boolean;
    confirmation?: boolean;
    idempotencyKey?: string;
  }): Promise<T> {
    return this.request<T>("POST", path, scope, body, options);
  }

  private async request<T>(
    method: "GET" | "POST",
    path: string,
    scope: TMcpScope,
    body?: unknown,
    options?: {
      dryRun?: boolean;
      confirmation?: boolean;
      idempotencyKey?: string;
    },
  ): Promise<T> {
    const identity = this.resolveIdentity();
    if (!identity.scopes.includes(scope)) {
      throw new Error(`This MCP key does not allow the ${scope} action.`);
    }
    const headers = new Headers({
      Authorization: `Bearer ${identity.machineToken}`,
    });
    if (body !== undefined) {
      headers.set("Content-Type", "application/json");
    }
    if (options?.dryRun) {
      headers.set("X-Dry-Run", "true");
    }
    if (options?.confirmation) {
      headers.set("X-Confirmation", "confirm");
    }
    headers.set("Idempotency-Key", options?.idempotencyKey ?? randomUUID());
    headers.set("X-Request-Id", randomUUID());

    const response = await fetch(`${this.apiUrl}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json: unknown = await response.json().catch(() => ({}));
    if (!response.ok) {
      const apiError = json as Partial<IApiError>;
      throw new LwmTestingApiError(apiError.error ?? `Request failed with ${response.status}`, response.status);
    }
    return json as T;
  }

  static idempotencyKey(action: string, payload: unknown): string {
    return createHash("sha256")
      .update(`${action}:${JSON.stringify(payload)}`)
      .digest("hex");
  }
}
