import type { FastifyRequest } from "fastify";
import { forbidden, unauthorized } from "../http.js";

/** preHandler for routes that require any signed-in account. */
export async function requireUser(request: FastifyRequest): Promise<void> {
  if (!request.user) throw unauthorized();
}

/** preHandler for every admin-only route. */
export async function requireAdmin(request: FastifyRequest): Promise<void> {
  if (!request.user) throw unauthorized();
  if (request.user.role !== "admin") throw forbidden("需要管理员权限");
}
