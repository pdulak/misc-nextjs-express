import type { Request } from "express";
import { LoginLog } from "../models";
import { getClientIp } from "./client-ip";

interface LoginAttempt {
  method: "password" | "google";
  success: boolean;
  userId?: number | null;
  email?: unknown;
  reason?: string | null;
}

/** Records a login attempt; never throws (logging must not break login). */
export async function logLoginAttempt(req: Request, attempt: LoginAttempt): Promise<void> {
  try {
    const email = typeof attempt.email === "string" ? attempt.email.trim().toLowerCase().slice(0, 255) : null;
    await LoginLog.create({
      method: attempt.method,
      success: attempt.success,
      userId: attempt.userId ?? null,
      email: email || null,
      reason: attempt.reason?.slice(0, 255) ?? null,
      ipAddress: getClientIp(req) || null,
      userAgent: (req.get("user-agent") || "").slice(0, 512) || null,
    });
  } catch (err) {
    console.error("Failed to write login log:", err);
  }
}
