import type { Request } from "express";
import type { TMachineTokenScope, IUser } from "../../shared/api";

export interface IUserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  role: IUser["role"];
  disabled: boolean;
  created_at: Date;
}

export function toUser(row: IUserRow): IUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    disabled: row.disabled,
    createdAt: row.created_at.toISOString(),
  };
}

export interface IAuthedRequest extends Request {
  user?: IUser;
  machineToken?: {
    id: string;
    name: string;
    scopes: TMachineTokenScope[];
  };
}

/** The signed-in user of a route that declares `user` access (the guard has refused anyone else). */
export function actor(request: IAuthedRequest): IUser {
  if (!request.user) {
    throw new Error("A route with user access has no user.");
  }
  return request.user;
}
