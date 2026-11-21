import type { FastifyReply, FastifyRequest } from "fastify";
import type { ZodError, ZodType } from "zod";
import type { Config } from "./config.js";

export class ApiError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function badRequest(message: string, fields?: Record<string, string>): ApiError {
  return new ApiError(400, "VALIDATION_ERROR", message, fields);
}

export function unauthorized(message = "请先登录"): ApiError {
  return new ApiError(401, "UNAUTHORIZED", message);
}

export function forbidden(message = "没有权限执行此操作"): ApiError {
  return new ApiError(403, "FORBIDDEN", message);
}

export function notFound(message = "资源不存在"): ApiError {
  return new ApiError(404, "NOT_FOUND", message);
}

export function payloadTooLarge(message = "文件太大了"): ApiError {
  return new ApiError(413, "PAYLOAD_TOO_LARGE", message);
}

export function zodFields(error: ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.map(String).join(".") || "form";
    if (!fields[key]) fields[key] = issue.message;
  }
  return fields;
}

export function parseWith<T>(schema: ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data ?? {});
  if (!result.success) {
    throw badRequest("请求参数有误，请检查后重试", zodFields(result.error));
  }
  return result.data;
}

/**
 * Cheap CSRF hardening for cookie-authenticated mutations: when a browser sends
 * an Origin header it must belong to this API or the configured frontend.
 */
export function assertAllowedOrigin(request: FastifyRequest, config: Config): void {
  const origin = request.headers.origin;
  if (!origin) return;
  const normalized = origin.replace(/\/$/, "");
  const allowed = new Set<string>();
  if (config.webOrigin) allowed.add(config.webOrigin.replace(/\/$/, ""));
  const host = request.headers.host;
  if (host) {
    allowed.add(`http://${host}`);
    allowed.add(`https://${host}`);
  }
  if (!allowed.has(normalized)) {
    throw forbidden("请求来源不被允许");
  }
}

export function setSessionCookie(
  reply: FastifyReply,
  token: string,
  config: Config,
  maxAgeSeconds: number,
): void {
  reply.setCookie("malsa_session", token, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: config.production,
    maxAge: maxAgeSeconds,
  });
}

export function clearSessionCookie(reply: FastifyReply, config: Config): void {
  reply.clearCookie("malsa_session", {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: config.production,
  });
}
