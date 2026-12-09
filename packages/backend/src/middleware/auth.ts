import type { Request, Response, NextFunction } from "express";
import { getPermissionCodes, PERMISSIONS } from "../lib/permissions";

export function isAuthenticated(req: Request, res: Response, next: NextFunction) {
  if (req.isAuthenticated()) {
    return next();
  }
  res.status(401).json({ message: "Unauthorized" });
}

/** Requires exactly this permission (use for "admin"). */
export function hasPermission(permissionCode: string) {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (!req.isAuthenticated() || !req.user) {
      return res.status(401).json({ message: "Unauthorized" });
    }
    try {
      const codes = await getPermissionCodes(req);
      if (codes.includes(permissionCode)) return next();
      res.status(403).json({ message: "Forbidden" });
    } catch {
      res.status(500).json({ message: "Internal server error" });
    }
  };
}

/** Requires the area permission (files / blood_pressure / music); admin always passes. */
export function hasAreaAccess(areaCode: string) {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (!req.isAuthenticated() || !req.user) {
      return res.status(401).json({ message: "Unauthorized" });
    }
    try {
      const codes = await getPermissionCodes(req);
      if (codes.includes(areaCode) || codes.includes(PERMISSIONS.ADMIN)) return next();
      res.status(403).json({ message: "Forbidden" });
    } catch {
      res.status(500).json({ message: "Internal server error" });
    }
  };
}
