import type { Request } from "express";

/**
 * Real client IP. Production traffic goes Cloudflare -> Caddy -> Docker, and Caddy does
 * not trust Cloudflare, so X-Forwarded-For only holds a Cloudflare address. Cloudflare's
 * Cf-Connecting-Ip carries the visitor IP; without it (local dev, direct origin access)
 * fall back to the connection address, i.e. the Docker gateway in production.
 * Note: a client hitting the origin directly could forge the header.
 */
export function getClientIp(req: Request): string {
  const cfIp = req.headers["cf-connecting-ip"];
  if (typeof cfIp === "string" && cfIp) return cfIp.trim();

  return req.socket.remoteAddress || "";
}
