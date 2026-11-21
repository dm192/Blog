import type { FastifyReply, FastifyRequest } from "fastify";
import type { Config } from "./config.js";
import { createVisitorId, hashVisitorId, isVisitorId, VISITOR_COOKIE } from "./auth.js";

/**
 * Return the visitor cookie, creating one when needed. The raw id never leaves
 * the browser: only its salted digest is stored for likes and view dedupe.
 */
export function ensureVisitorId(
  request: FastifyRequest,
  reply: FastifyReply,
  config: Config,
): string {
  const existing = request.cookies[VISITOR_COOKIE];
  if (isVisitorId(existing)) return existing;
  const visitorId = createVisitorId();
  reply.setCookie(VISITOR_COOKIE, visitorId, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: config.production,
    maxAge: 60 * 60 * 24 * 365,
  });
  return visitorId;
}

export function visitorHashFromRequest(request: FastifyRequest): string | null {
  const existing = request.cookies[VISITOR_COOKIE];
  return isVisitorId(existing) ? hashVisitorId(existing) : null;
}

export function visitorHashForRequest(
  request: FastifyRequest,
  reply: FastifyReply,
  config: Config,
): string {
  return hashVisitorId(ensureVisitorId(request, reply, config));
}
