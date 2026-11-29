import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import multipart from "@fastify/multipart";
import rateLimit from "@fastify/rate-limit";
import Fastify, { type FastifyInstance } from "fastify";
import { hashSessionToken, SESSION_COOKIE } from "./auth.js";
import { loadConfig, type Config } from "./config.js";
import { openDatabase, type Db } from "./db.js";
import { ApiError, assertAllowedOrigin } from "./http.js";
import { registerAccountRoutes } from "./routes/account.js";
import { registerAdminRoutes } from "./routes/admin.js";
import { registerAuthRoutes } from "./routes/auth.js";
import { registerCommentRoutes } from "./routes/comments.js";
import { registerFeedRoutes } from "./routes/feeds.js";
import { registerPollRoutes } from "./routes/polls.js";
import { registerPostRoutes } from "./routes/posts.js";
import { registerSetupRoutes } from "./routes/setup.js";
import { registerSiteRoutes } from "./routes/site.js";
import { getSetupToken, setupTokenPath } from "./oauth/security.js";
import { seedDatabase } from "./seed.js";
import { createStore, type Store } from "./store.js";
import { registerUploadsStatic, registerWebStatic } from "./web-static.js";

export interface CreateAppOptions {
  config?: Partial<Config>;
  logger?: boolean;
}

export interface BuiltApp {
  app: FastifyInstance;
  config: Config;
  store: Store;
  db: Db;
}

export async function createApp(options: CreateAppOptions = {}): Promise<BuiltApp> {
  const config = loadConfig(options.config);
  const db = openDatabase(config.dbPath);
  const store = createStore(db);
  seedDatabase(store, config);

  const app = Fastify({
    logger: options.logger ? { level: config.logLevel } : false,
    bodyLimit: 2 * 1024 * 1024,
  });

  app.decorateRequest("user", null);
  app.addContentTypeParser(
    "application/x-www-form-urlencoded",
    { parseAs: "string" },
    (_request, body, done) => {
      try {
        const params: Record<string, string> = {};
        for (const [key, value] of new URLSearchParams(String(body))) params[key] = value;
        done(null, params);
      } catch (error) {
        done(error as Error, undefined);
      }
    },
  );
  await app.register(cookie);
  await app.register(multipart, {
    limits: { fileSize: 6 * 1024 * 1024, files: 1, fields: 10 },
  });
  if (config.rateLimitEnabled) {
    await app.register(rateLimit, { global: false });
  }
  if (config.webOrigin) {
    await app.register(cors, { origin: config.webOrigin, credentials: true });
  }

  app.addHook("preHandler", async (request) => {
    const token = request.cookies[SESSION_COOKIE];
    if (!token) return;
    request.user = store.findSession(hashSessionToken(token));
  });

  app.addHook("preHandler", async (request) => {
    if (request.method === "GET" || request.method === "HEAD" || request.method === "OPTIONS") {
      return;
    }
    if (request.url.startsWith("/api/admin")) {
      assertAllowedOrigin(request, config);
    }
  });

  // Register the error handler before any route: Fastify snapshots the handler
  // into each route context when the route is registered.
  app.setErrorHandler((error: unknown, request, reply) => {
    if (error instanceof ApiError) {
      return reply.code(error.statusCode).send({
        error: {
          code: error.code,
          message: error.message,
          ...(error.fields ? { fields: error.fields } : {}),
        },
      });
    }
    const err = error as { statusCode?: number; code?: string; message?: string };
    const statusCode = typeof err.statusCode === "number" ? err.statusCode : 500;
    if (statusCode >= 400 && statusCode < 500) {
      const code = typeof err.code === "string" ? err.code : "REQUEST_ERROR";
      const message =
        statusCode === 413
          ? "上传内容太大"
          : statusCode === 429
            ? "操作太频繁了，请稍后再试"
            : statusCode === 415
              ? "不支持的请求格式"
              : "请求无法处理";
      return reply.code(statusCode).send({ error: { code, message } });
    }
    request.log.error({ err }, "unhandled error");
    return reply.code(500).send({
      error: {
        code: "INTERNAL_ERROR",
        message: config.production ? "服务器开小差了，请稍后再试" : (err.message ?? "服务器错误"),
      },
    });
  });

  if (!store.isAuthInitialized() && store.countAdmins() === 0) {
    const token = getSetupToken(config);
    app.log.warn(
      `[auth] first-run setup required at /setup; remote setup token: ${token ?? "(unavailable)"} (stored in ${setupTokenPath(config)})`,
    );
  }

  const ctx = { config, store };
  await registerSiteRoutes(app, ctx);
  await registerPostRoutes(app, ctx);
  await registerCommentRoutes(app, ctx);
  await registerPollRoutes(app, ctx);
  await registerAuthRoutes(app, ctx);
  await registerSetupRoutes(app, ctx);
  await registerAccountRoutes(app, ctx);
  await registerAdminRoutes(app, ctx);
  await registerFeedRoutes(app, ctx);
  await registerUploadsStatic(app, config);

  if (config.serveWeb) {
    await registerWebStatic(app, config, store);
  } else {
    app.setNotFoundHandler((request, reply) => {
      return reply.code(404).send({ error: { code: "NOT_FOUND", message: "接口不存在" } });
    });
  }

  app.addHook("onClose", async () => {
    try {
      db.close();
    } catch {
      /* already closed */
    }
  });

  return { app, config, store, db };
}
