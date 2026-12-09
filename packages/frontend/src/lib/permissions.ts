import type { User } from "./types";

export const AREAS = {
  FILES: "files",
  BLOOD_PRESSURE: "blood_pressure",
  MUSIC: "music",
} as const;

export type Area = (typeof AREAS)[keyof typeof AREAS];

export function isAdmin(user: User | null): boolean {
  return !!user?.permissions.includes("admin");
}

/** Area access mirrors the backend: the area permission, or admin. */
export function canAccess(user: User | null, area: string): boolean {
  return !!user && (user.permissions.includes(area) || isAdmin(user));
}
