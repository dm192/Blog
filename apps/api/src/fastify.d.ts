import type { AuthUser } from "@malsa/shared";

declare module "fastify" {
  interface FastifyRequest {
    /** Resolved from the session cookie on every request by `createApp`. */
    user: AuthUser | null;
  }
}

export {};
