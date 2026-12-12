import type { TRole } from "./api";

/** One place for who may do what: the server enforces it, the web app only greys things out. */

export const ACCESS_LEVELS = ["open", "user", "admin"] as const;
export type TAccess = (typeof ACCESS_LEVELS)[number];

const RANK: Record<TRole, number> = { user: 1, admin: 2 };
const REQUIRED_RANK: Record<Exclude<TAccess, "open">, number> = { user: 1, admin: 2 };

export function roleAllows(role: TRole, required: Exclude<TAccess, "open">): boolean {
  return RANK[role] >= REQUIRED_RANK[required];
}
