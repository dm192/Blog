import type { FastifyInstance } from "fastify";
import type { RouteContext } from "./context.js";

export async function registerSiteRoutes(
  app: FastifyInstance,
  ctx: RouteContext,
): Promise<void> {
  app.get("/api/health", async () => ({
    data: {
      ok: true,
      service: "malsa-blog-api",
      now: new Date().toISOString(),
    },
  }));

  app.get("/api/site", async () => ({
    data: {
      settings: ctx.store.getSettings(),
      stats: ctx.store.getPublicStats(),
    },
  }));

  app.get("/api/tags", async () => ({
    data: ctx.store.listTags({ publicOnly: true }),
  }));

  app.get("/api/archive", async () => ({
    data: ctx.store.getArchive(),
  }));
}
