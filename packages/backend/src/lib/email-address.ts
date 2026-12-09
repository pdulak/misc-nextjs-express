import { fn, col, where, Op } from "sequelize";
import { User } from "../models";

export function normalizeEmail(email: unknown): string | null {
  if (typeof email !== "string") return null;
  const trimmed = email.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) ? trimmed : null;
}

/** Case-insensitive lookup (Google and older rows may differ in case). */
export function findUserByEmail(email: string, excludeId?: number) {
  return User.findOne({
    where: {
      [Op.and]: [
        where(fn("lower", col("email")), email.toLowerCase()),
        ...(excludeId ? [{ id: { [Op.ne]: excludeId } }] : []),
      ],
    },
  });
}
