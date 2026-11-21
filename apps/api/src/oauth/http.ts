import type { FastifyRequest } from "fastify";
import type { Config } from "../config.js";

/** Prefer PUBLIC_ORIGIN; fall back to the request origin for local development. */
export function requestOrigin(request: FastifyRequest, config: Config): string {
  const configured = config.publicOrigin.trim().replace(/\/$/, "");
  if (configured) return configured;
  const host = request.headers.host ?? `${config.host}:${config.port}`;
  const forwardedProto = request.headers["x-forwarded-proto"];
  const protocol =
    typeof forwardedProto === "string" && forwardedProto.split(",")[0]?.trim() === "https"
      ? "https"
      : request.protocol;
  return `${protocol}://${host}`;
}

export function callbackUri(origin: string, provider: string): string {
  return `${origin}/api/auth/oauth/${provider}/callback`;
}

export function safeReturnTo(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return fallback;
  }
  return trimmed.slice(0, 500);
}

export function errorRedirect(flow: string, code: string): string {
  if (flow === "setup") return `/setup?error=${encodeURIComponent(code)}`;
  if (flow === "link") return `/account?error=${encodeURIComponent(code)}`;
  return `/login?error=${encodeURIComponent(code)}`;
}
