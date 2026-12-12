import type { ZodType } from "zod";
import { errorAnswerSchema } from "@shared/api";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** Every answer is checked with its schema from shared/api.ts: never type a response by hand. */
export async function api<TAnswer>(
  method: "GET" | "POST",
  path: string,
  schema: ZodType<TAnswer>,
  body?: unknown,
): Promise<TAnswer> {
  const response = await fetch(path, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: "same-origin",
  });
  const json: unknown = await response.json().catch(() => ({}));
  if (!response.ok) {
    const failure = errorAnswerSchema.safeParse(json);
    throw new ApiError(failure.success ? failure.data.error : "Request failed", response.status);
  }
  return schema.parse(json);
}
