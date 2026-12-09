import type { Request } from "express";
import { Permission, UserPermission, User } from "../models";

export const PERMISSIONS = {
  ADMIN: "admin",
  /** Marker given to every account; login itself is controlled by User.is_active */
  USER: "user",
  FILES: "files",
  BLOOD_PRESSURE: "blood_pressure",
  MUSIC: "music",
} as const;

export const AREA_PERMISSIONS = [
  PERMISSIONS.FILES,
  PERMISSIONS.BLOOD_PRESSURE,
  PERMISSIONS.MUSIC,
] as const;

export const PERMISSION_NAMES: Record<string, string> = {
  admin: "Admin",
  user: "User",
  files: "Files",
  blood_pressure: "Blood Pressure",
  music: "Music",
};

type AuthedRequest = Request & { permissionCodes?: string[] };

/** Permission codes of the logged-in user, cached on the request. */
export async function getPermissionCodes(req: Request): Promise<string[]> {
  const r = req as AuthedRequest;
  if (r.permissionCodes) return r.permissionCodes;
  const user = req.user as User | undefined;
  if (!user) return [];
  r.permissionCodes = await permissionCodesForUser(user.id);
  return r.permissionCodes;
}

export async function permissionCodesForUser(userId: number): Promise<string[]> {
  const rows = await UserPermission.findAll({
    where: { userId },
    include: [{ model: Permission }],
  });
  return rows.map((row: any) => row.Permission?.code).filter(Boolean);
}

export async function isAdmin(req: Request): Promise<boolean> {
  return (await getPermissionCodes(req)).includes(PERMISSIONS.ADMIN);
}

export function currentUserId(req: Request): number {
  return (req.user as User).id;
}

/** Gives a new account the base "user" permission. */
export async function grantUserPermission(userId: number): Promise<void> {
  const [permission] = await Permission.findOrCreate({
    where: { code: PERMISSIONS.USER },
    defaults: { code: PERMISSIONS.USER, name: PERMISSION_NAMES.user },
  });
  await UserPermission.findOrCreate({
    where: { userId, permissionId: permission.id },
    defaults: { userId, permissionId: permission.id },
  });
}
