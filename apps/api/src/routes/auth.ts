import type { AuthStatus, OAuthProvider } from "@malsa/shared";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  createSessionToken,
  hashSessionToken,
  SESSION_COOKIE,
} from "../auth.js";
import type { Config } from "../config.js";
import {
  clearSessionCookie,
  forbidden,
  notFound,
  setSessionCookie,
  unauthorized,
} from "../http.js";
import {
  callbackUri,
  errorRedirect,
  requestOrigin,
  safeReturnTo,
} from "../oauth/http.js";
import { exchangeCodeForProfile, createOAuthState, type OAuthStateData } from "../oauth/flow.js";
import { isOAuthProvider } from "../oauth/providers.js";
import { runtimeConfigFor, providerInfos } from "../oauth/registry.js";
import {
  isLoopbackIp,
  OAUTH_STATE_COOKIE,
  readSetupSession,
  SETUP_COOKIE,
  stateBox,
} from "../oauth/security.js";
import type { RouteContext } from "./context.js";

function sessionExpiry(config: Config): string {
  return new Date(Date.now() + config.sessionTtlDays * 24 * 60 * 60 * 1000).toISOString();
}

function needsSetup(ctx: RouteContext): boolean {
  return !ctx.store.isAuthInitialized() && ctx.store.countAdmins() === 0;
}

function authStatus(request: FastifyRequest, ctx: RouteContext): AuthStatus {
  const local = isLoopbackIp(request.ip);
  const setup = needsSetup(ctx);
  return {
    initialized: ctx.store.isAuthInitialized(),
    needsSetup: setup,
    setupLocal: local,
    setupTokenRequired: setup && !local,
    devLoginEnabled: ctx.config.allowDevLogin && local,
    providers: providerInfos(ctx.config, ctx.store),
  };
}

function stateFromCookie(
  request: FastifyRequest,
  config: Config,
): OAuthStateData | null {
  const raw = stateBox(config).open(request.cookies[OAUTH_STATE_COOKIE]);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as OAuthStateData;
    if (parsed.expiresAt <= Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

function stateCookie(reply: FastifyReply, config: Config, state: OAuthStateData): void {
  reply.setCookie(OAUTH_STATE_COOKIE, stateBox(config).seal(JSON.stringify(state)), {
    path: "/",
    httpOnly: true,
    sameSite: config.production ? "none" : "lax",
    secure: config.production,
    maxAge: 10 * 60,
  });
}

function clearStateCookie(reply: FastifyReply, config: Config): void {
  reply.clearCookie(OAUTH_STATE_COOKIE, {
    path: "/",
    httpOnly: true,
    sameSite: config.production ? "none" : "lax",
    secure: config.production,
  });
}

function callbackParams(request: FastifyRequest): URL {
  const host = request.headers.host ?? "127.0.0.1";
  const url = new URL(
    typeof request.raw.url === "string" ? request.raw.url : request.url,
    `${request.protocol}://${host}`,
  );
  if (request.method === "POST" && request.body && typeof request.body === "object") {
    for (const [key, value] of Object.entries(request.body as Record<string, unknown>)) {
      if (typeof value === "string") url.searchParams.set(key, value);
    }
  }
  return url;
}

async function startSession(
  ctx: RouteContext,
  reply: FastifyReply,
  accountId: number,
): Promise<void> {
  ctx.store.deleteExpiredSessions();
  const { token, tokenHash } = createSessionToken();
  ctx.store.createSession(tokenHash, accountId, sessionExpiry(ctx.config));
  setSessionCookie(
    reply,
    token,
    ctx.config,
    ctx.config.sessionTtlDays * 24 * 60 * 60,
  );
}

export async function registerAuthRoutes(
  app: FastifyInstance,
  ctx: RouteContext,
): Promise<void> {
  app.get("/api/auth/status", async (request) => {
    return { data: authStatus(request, ctx) };
  });

  app.get("/api/auth/me", async (request) => {
    return { data: { user: request.user } };
  });

  app.post("/api/auth/logout", async (request, reply) => {
    const token = request.cookies[SESSION_COOKIE];
    if (token) ctx.store.deleteSession(hashSessionToken(token));
    clearSessionCookie(reply, ctx.config);
    return { data: { ok: true } };
  });

  app.get<{
    Params: { provider: string };
    Querystring: { flow?: string; returnTo?: string };
  }>(
    "/api/auth/oauth/:provider/start",
    { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } },
    async (request, reply) => {
      const provider = request.params.provider;
      if (!isOAuthProvider(provider)) throw notFound("不支持的登录方式");
      const flow =
        request.query.flow === "setup" || request.query.flow === "link"
          ? request.query.flow
          : "login";

      if (flow === "setup") {
        if (!needsSetup(ctx)) throw forbidden("初始化已经完成");
        if (
          !readSetupSession(ctx.config, request.cookies[SETUP_COOKIE]) &&
          !isLoopbackIp(request.ip)
        ) {
          throw forbidden("请先完成初始化校验");
        }
      } else if (flow === "link") {
        if (!request.user) throw unauthorized();
      } else if (needsSetup(ctx)) {
        return reply.redirect("/setup");
      }

      const runtime = runtimeConfigFor(ctx.config, ctx.store, provider);
      const stored = ctx.store.getStoredProvider(provider);
      if (!runtime || !stored?.enabled) {
        return reply.redirect(errorRedirect(flow, "provider_not_configured"));
      }

      const origin = requestOrigin(request, ctx.config);
      const redirectUri = callbackUri(origin, provider);
      const state = createOAuthState({
        provider,
        flow,
        ...(flow === "link" && request.user ? { accountId: request.user.id } : {}),
        redirectUri,
        returnTo: safeReturnTo(
          request.query.returnTo,
          flow === "setup" ? "/admin" : flow === "link" ? "/account" : "/",
        ),
      });
      stateCookie(reply, ctx.config, state);
      try {
        const url = await import("../oauth/flow.js").then((m) =>
          m.buildAuthorizationUrl(runtime, state),
        );
        return reply.redirect(url);
      } catch (error) {
        request.log.warn({ err: error, provider }, "oauth authorization start failed");
        return reply.redirect(errorRedirect(flow, "provider_unreachable"));
      }
    },
  );

  const callbackHandler = async (
    request: FastifyRequest,
    reply: FastifyReply,
    providerParam: string,
  ) => {
    const provider = providerParam as OAuthProvider;
    const state = stateFromCookie(request, ctx.config);
    clearStateCookie(reply, ctx.config);
    const flow = state?.flow ?? "login";

    if (!isOAuthProvider(provider) || !state || state.provider !== provider) {
      return reply.redirect(errorRedirect(flow, "oauth_state_invalid"));
    }

    const currentUrl = callbackParams(request);
    const oauthError = currentUrl.searchParams.get("error");
    if (oauthError) {
      request.log.info({ provider, oauthError }, "oauth provider returned an error");
      return reply.redirect(errorRedirect(flow, "oauth_cancelled"));
    }
    const code = currentUrl.searchParams.get("code");
    if (!code) return reply.redirect(errorRedirect(flow, "oauth_code_missing"));

    const runtime = runtimeConfigFor(ctx.config, ctx.store, provider);
    if (!runtime) return reply.redirect(errorRedirect(flow, "provider_not_configured"));

    try {
      const profile = await exchangeCodeForProfile(runtime, state, {
        code,
        callbackUrl: currentUrl,
      });

      if (flow === "setup") {
        if (!needsSetup(ctx)) return reply.redirect("/login?error=already_initialized");
        if (
          !readSetupSession(ctx.config, request.cookies[SETUP_COOKIE]) &&
          !isLoopbackIp(request.ip)
        ) {
          return reply.redirect(errorRedirect("setup", "setup_session_expired"));
        }
        const accountId = ctx.store.createAccount({
          displayName: profile.name.slice(0, 40) || provider,
          avatarUrl: profile.avatarUrl,
          role: "admin",
        });
        ctx.store.linkOAuthAccount(accountId, profile);
        ctx.store.markAuthInitialized();
        reply.clearCookie(SETUP_COOKIE, {
          path: "/",
          httpOnly: true,
          sameSite: "lax",
          secure: ctx.config.production,
        });
        (await import("../oauth/security.js")).clearSetupToken(ctx.config);
        await startSession(ctx, reply, accountId);
        return reply.redirect(safeReturnTo(state.returnTo, "/admin"));
      }

      if (flow === "link") {
        const accountId = request.user?.id ?? state.accountId;
        if (!accountId) return reply.redirect(errorRedirect("link", "login_required"));
        ctx.store.linkOAuthAccount(accountId, profile);
        return reply.redirect(safeReturnTo(state.returnTo, "/account"));
      }

      if (needsSetup(ctx)) return reply.redirect("/setup");

      let account = ctx.store.findAccountByOAuth(provider, profile.subject);
      if (!account && profile.emailVerified && profile.email) {
        account = ctx.store.findAccountByVerifiedEmail(profile.email);
      }
      if (!account) {
        const accountId = ctx.store.createAccount({
          displayName: profile.name.slice(0, 40) || provider,
          avatarUrl: profile.avatarUrl,
          role: "member",
        });
        ctx.store.linkOAuthAccount(accountId, profile);
        account = ctx.store.getAccountById(accountId);
      } else {
        try {
          ctx.store.linkOAuthAccount(account.id, profile);
        } catch (error) {
          request.log.warn({ err: error, provider }, "oauth link conflict");
        }
      }
      if (!account) return reply.redirect(errorRedirect(flow, "account_failed"));
      await startSession(ctx, reply, account.id);
      return reply.redirect(safeReturnTo(state.returnTo, "/"));
    } catch (error) {
      request.log.warn({ err: error, provider, flow }, "oauth callback failed");
      return reply.redirect(errorRedirect(flow, "oauth_failed"));
    }
  };

  app.get<{ Params: { provider: string } }>(
    "/api/auth/oauth/:provider/callback",
    { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } },
    async (request, reply) => callbackHandler(request, reply, request.params.provider),
  );

  app.post<{ Params: { provider: string } }>(
    "/api/auth/oauth/:provider/callback",
    { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } },
    async (request, reply) => callbackHandler(request, reply, request.params.provider),
  );

  // Local-only test login. Disabled by default; never expose it in production.
  app.post<{ Body: { role?: string } }>("/api/auth/dev-login", async (request, reply) => {
    if (!ctx.config.allowDevLogin || !isLoopbackIp(request.ip)) {
      throw notFound("接口不存在");
    }
    const role = request.body?.role === "member" ? "member" : "admin";
    const displayName = role === "admin" ? "Dev Admin" : "Dev Member";
    let account = ctx.store.findAccountByDisplayName(displayName);
    if (!account) {
      const id = ctx.store.createAccount({
        displayName,
        avatarUrl: "",
        role,
        bio: "本地开发测试账户",
      });
      account = ctx.store.getAccountById(id);
    }
    if (!account) throw new Error("could not create dev account");
    if (role === "admin" && !ctx.store.isAuthInitialized()) {
      ctx.store.markAuthInitialized();
      (await import("../oauth/security.js")).clearSetupToken(ctx.config);
    }
    await startSession(ctx, reply, account.id);
    return { data: { user: account } };
  });

  app.get("/api/auth/setup-session", async (request) => {
    if (!needsSetup(ctx)) return { data: { initialized: true } };
    if (!isLoopbackIp(request.ip)) return { data: { required: true } };
    return { data: { required: false } };
  });

}
