import type { Request } from "express";

// Crawlers that render JS (Meta, Googlebot, headless browsers) would otherwise count as views.
// Same pattern was used for the one-time Caddy log import, keeping the stats consistent.
const BOT_USER_AGENT = /bot|crawl|spider|slurp|facebookexternalhit|preview|headless/i;

export function isBot(req: Request): boolean {
  return BOT_USER_AGENT.test(req.get("user-agent") || "");
}
