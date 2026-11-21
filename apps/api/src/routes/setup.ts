import {
  providerConfigInputSchema,
  type ProviderConfigInput,
} from "@malsa/shared";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { assertAllowedOrigin, badRequest, forbidden, parseWith } from "../http.js";
import { PROVIDER_LIST } from "../oauth/providers.js";
import {
  providerAdminViews,
  providerInfos,
  saveProviderInput,
} from "../oauth/registry.js";
import {
  createSetupSessionToken,
  getSetupToken,
  isLoopbackIp,
  readSetupSession,
  safeEqual,
  SETUP_COOKIE,
  SETUP_COOKIE_TTL_SECONDS,
} from "../oauth/security.js";
import type { RouteContext } from "./context.js";
import { requireAdmin } from "./guards.js";

function needsSetup(ctx: RouteContext): boolean {
  return !ctx.store.isAuthInitialized() && ctx.store.countAdmins() === 0;
}

function hasSetupAccess(request: FastifyRequest, ctx: RouteContext): boolean {
  return (
    isLoopbackIp(request.ip) ||
    readSetupSession(ctx.config, request.cookies[SETUP_COOKIE])
  );
}

export async function registerSetupRoutes(
  app: FastifyInstance,
  ctx: RouteContext,
): Promise<void> {
  app.get("/api/setup", async (request) => {
    const setup = needsSetup(ctx);
    return {
      data: {
        needsSetup: setup,
        initialized: ctx.store.isAuthInitialized(),
        local: isLoopbackIp(request.ip),
        tokenRequired: setup && !isLoopbackIp(request.ip),
        access: setup && hasSetupAccess(request, ctx),
        devLoginEnabled: ctx.config.allowDevLogin && isLoopbackIp(request.ip),
        providers: providerInfos(ctx.config, ctx.store),
        definitions: PROVIDER_LIST.map((def) => ({
          id: def.id,
          label: def.label,
          hint: def.hint,
          fields: def.fields.map((field) => ({
            key: field.key,
            label: field.label,
            placeholder: field.placeholder ?? "",
            hint: field.hint ?? "",
            secret: Boolean(field.secret),
            textarea: Boolean(field.textarea),
            required: Boolean(field.required),
          })),
        })),
      },
    };
  });

  app.post<{ Body: { token?: string } }>("/api/setup/session", async (request, reply) => {
    if (!needsSetup(ctx)) throw forbidden("初始化已经完成");
    const local = isLoopbackIp(request.ip);
    if (!local) {
      const expected = getSetupToken(ctx.config);
      const candidate = typeof request.body?.token === "string" ? request.body.token : "";
      if (!expected || !candidate || !safeEqual(candidate, expected)) {
        throw forbidden("初始化口令不正确");
      }
    }
    reply.setCookie(SETUP_COOKIE, createSetupSessionToken(ctx.config), {
      path: "/",
      httpOnly: true,
      sameSite: ctx.config.production ? "none" : "lax",
      secure: ctx.config.production,
      maxAge: SETUP_COOKIE_TTL_SECONDS,
    });
    return { data: { ok: true, local } };
  });

  app.put<{ Body: ProviderConfigInput }>(
    "/api/setup/providers",
    async (request: FastifyRequest<{ Body: ProviderConfigInput }>) => {
      if (!needsSetup(ctx)) throw forbidden("初始化已经完成");
      if (!hasSetupAccess(request, ctx)) throw forbidden("请先完成初始化校验");
      assertAllowedOrigin(request, ctx.config);
      const input = parseWith(providerConfigInputSchema, request.body);
      try {
        saveProviderInput(ctx.config, ctx.store, input);
      } catch (error) {
        throw badRequest(error instanceof Error ? error.message : "保存失败");
      }
      return { data: { providers: providerInfos(ctx.config, ctx.store) } };
    },
  );

  app.get(
    "/api/admin/auth/providers",
    { preHandler: requireAdmin },
    async () => {
      return {
        data: {
          providers: providerAdminViews(ctx.config, ctx.store),
          definitions: PROVIDER_LIST.map((def) => ({
            id: def.id,
            label: def.label,
            hint: def.hint,
            fields: def.fields,
          })),
          publicOrigin: ctx.config.publicOrigin,
        },
      };
    },
  );

  app.put<{ Body: ProviderConfigInput }>(
    "/api/admin/auth/providers",
    { preHandler: requireAdmin },
    async (request: FastifyRequest<{ Body: ProviderConfigInput }>) => {
      const input = parseWith(providerConfigInputSchema, request.body);
      try {
        saveProviderInput(ctx.config, ctx.store, input);
      } catch (error) {
        throw badRequest(error instanceof Error ? error.message : "保存失败");
      }
      return { data: { providers: providerAdminViews(ctx.config, ctx.store) } };
    },
  );
}
