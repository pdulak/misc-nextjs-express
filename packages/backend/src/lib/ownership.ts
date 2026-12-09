import type { Request } from "express";
import { User } from "../models";
import { currentUserId, isAdmin } from "./permissions";

/**
 * Which owner's records a list request may see.
 * Regular users: always their own. Admin: ?userId=<id> or ?userId=all; defaults to own.
 * Returns a Sequelize where fragment ({} = everyone).
 */
export async function listScope(req: Request): Promise<{ userId?: number }> {
  const me = currentUserId(req);
  if (!(await isAdmin(req))) return { userId: me };
  const requested = req.query.userId;
  if (requested === "all") return {};
  const id = Number(requested);
  return { userId: Number.isInteger(id) && id > 0 ? id : me };
}

/** Owner for a new record: self, or (admin only) body.userId of an existing user. */
export async function ownerForCreate(req: Request): Promise<number | null> {
  const me = currentUserId(req);
  const requested = Number(req.body?.userId);
  if (!requested || requested === me || !(await isAdmin(req))) return me;
  const user = await User.findByPk(requested);
  return user ? user.id : null;
}

/** Owner or admin may act on a record; callers answer 404 otherwise (no existence leak). */
export async function canManage(req: Request, record: { userId: number | null }): Promise<boolean> {
  if (!req.user) return false;
  return record.userId === currentUserId(req) || (await isAdmin(req));
}

/** Authors for admin "all" views: id -> display name. */
export async function authorNames(userIds: (number | null)[]): Promise<Map<number, string>> {
  const ids = [...new Set(userIds.filter((id): id is number => id != null))];
  if (ids.length === 0) return new Map();
  const users = await User.findAll({ where: { id: ids }, attributes: ["id", "name", "email"] });
  return new Map(users.map((u) => [u.id, u.name || u.email || `#${u.id}`]));
}
