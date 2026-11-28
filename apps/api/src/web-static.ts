import fastifyStatic from "@fastify/static";
import { escapeXml } from "@malsa/shared";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import type { Config } from "./config.js";
import type { Store } from "./store.js";

/** Serve the uploaded images from `<uploadDir>` under `/uploads/`. */
export async function registerUploadsStatic(
  app: FastifyInstance,
  config: Config,
): Promise<void> {
  mkdirSync(config.uploadDir, { recursive: true });
  await app.register(fastifyStatic, {
    root: config.uploadDir,
    prefix: "/uploads/",
    decorateReply: false,
    cacheControl: true,
    maxAge: "30d",
    immutable: true,
  });
}

function replaceSiteTokens(template: string, store: Store): string {
  const settings = store.getSettings();
  const bootIdentity = {
    siteTitle: settings.siteTitle,
    brandLatin: settings.brandLatin,
    brandSubtitle: settings.brandSubtitle,
    introSubtitle: settings.introSubtitle,
    introKicker: settings.introKicker,
  };
  // JSON inside a script tag must not contain literal </script> sequences or
  // HTML-sensitive characters. Escape the value rather than injecting raw text.
  const bootJson = JSON.stringify(bootIdentity)
    .replaceAll("<", "\\u003c")
    .replaceAll(">", "\\u003e")
    .replaceAll("&", "\\u0026");
  return template
    .replaceAll("__SITE_TITLE__", escapeXml(settings.siteTitle))
    .replaceAll("__SITE_DESCRIPTION__", escapeXml(settings.siteDescription))
    .replaceAll("__SITE_BRAND__", escapeXml(settings.brandLatin))
    .replaceAll("__SITE_BOOT_JSON__", bootJson);
}

/** Serve the built SPA in production (`SERVE_WEB=1`) with an index fallback. */
export async function registerWebStatic(
  app: FastifyInstance,
  config: Config,
  store: Store,
): Promise<void> {
  const indexFile = path.join(config.webDist, "index.html");
  if (!existsSync(indexFile)) {
    app.log.warn(
      `[web] frontend build not found at ${config.webDist}; skipping static hosting (run npm run build first)`,
    );
    app.setNotFoundHandler((request, reply) => {
      return reply.code(404).send({ error: { code: "NOT_FOUND", message: "资源不存在" } });
    });
    return;
  }

  const template = readFileSync(indexFile, "utf8");
  const renderIndex = () => replaceSiteTokens(template, store);

  app.get("/", async (_request, reply) => {
    return reply
      .header("cache-control", "no-cache")
      .type("text/html; charset=utf-8")
      .send(renderIndex());
  });
  app.get("/index.html", async (_request, reply) => {
    return reply
      .header("cache-control", "no-cache")
      .type("text/html; charset=utf-8")
      .send(renderIndex());
  });

  await app.register(fastifyStatic, {
    root: config.webDist,
    prefix: "/",
    index: false,
    cacheControl: true,
    maxAge: "1h",
    setHeaders(response, filePath) {
      if (filePath.endsWith("index.html")) {
        response.header("cache-control", "no-cache");
      } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
        response.header("cache-control", "public, max-age=31536000, immutable");
      }
    },
  });

  app.setNotFoundHandler((request, reply) => {
    const acceptsHtml = (request.headers.accept ?? "").includes("text/html");
    const isApi = request.url.startsWith("/api") || request.url.startsWith("/uploads");
    if (request.method === "GET" && !isApi && acceptsHtml) {
      return reply
        .header("cache-control", "no-cache")
        .type("text/html; charset=utf-8")
        .send(renderIndex());
    }
    return reply.code(404).send({ error: { code: "NOT_FOUND", message: "资源不存在" } });
  });
}
