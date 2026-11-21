import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type {
  AccountPayload,
  AccountProfile,
  AdminAuthProvidersPayload,
  AuthStatus,
  SetupStatus,
  UploadResult,
} from "@malsa/shared";
import { runtimeConfigFor } from "../src/oauth/registry.js";
import {
  PNG_BYTES,
  cookieHeader,
  cookieValue,
  createAccountSession,
  createTestApp,
  devLogin,
  multipartBody,
  oauthProfile,
  remoteInject,
  type TestContext,
} from "./helpers.js";

const PROVIDER_IDS = ["google", "github", "microsoft", "apple", "x"];

describe("auth status and dev login", () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await ctx.close();
  });

  it("starts uninitialized with dev login available on loopback only", async () => {
    const local = await ctx.app.inject({ method: "GET", url: "/api/auth/status" });
    expect(local.statusCode).toBe(200);
    const status = local.json<{ data: AuthStatus }>().data;
    expect(status.initialized).toBe(false);
    expect(status.needsSetup).toBe(true);
    expect(status.setupLocal).toBe(true);
    expect(status.setupTokenRequired).toBe(false);
    expect(status.devLoginEnabled).toBe(true);
    expect(status.providers.map((provider) => provider.id)).toEqual(PROVIDER_IDS);
    expect(status.providers.every((provider) => !provider.configured && !provider.enabled)).toBe(
      true,
    );

    const remote = await remoteInject(ctx.app, { method: "GET", url: "/api/auth/status" });
    const remoteStatus = remote.json<{ data: AuthStatus }>().data;
    expect(remoteStatus.setupLocal).toBe(false);
    expect(remoteStatus.setupTokenRequired).toBe(true);
    expect(remoteStatus.devLoginEnabled).toBe(false);

    const me = await ctx.app.inject({ method: "GET", url: "/api/auth/me" });
    expect(me.json<{ data: { user: AccountProfile | null } }>().data.user).toBeNull();
  });

  it("creates dev accounts and marks auth initialized only for admins", async () => {
    const member = await devLogin(ctx.app, "member");
    expect(member.user.displayName).toBe("Dev Member");
    expect(member.user.role).toBe("member");
    expect(member.cookie).toContain("malsa_session=");

    const stillUninitialized = (
      await ctx.app.inject({ method: "GET", url: "/api/auth/status" })
    ).json<{ data: AuthStatus }>().data;
    expect(stillUninitialized.initialized).toBe(false);
    expect(stillUninitialized.needsSetup).toBe(true);

    const admin = await devLogin(ctx.app, "admin");
    expect(admin.user.displayName).toBe("Dev Admin");
    expect(admin.user.role).toBe("admin");

    const initialized = (
      await ctx.app.inject({ method: "GET", url: "/api/auth/status" })
    ).json<{ data: AuthStatus }>().data;
    expect(initialized.initialized).toBe(true);
    expect(initialized.needsSetup).toBe(false);

    const me = await ctx.app.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: { cookie: admin.cookie },
    });
    expect(me.json<{ data: { user: AccountProfile } }>().data.user.displayName).toBe(
      "Dev Admin",
    );

    const remote = await remoteInject(ctx.app, {
      method: "POST",
      url: "/api/auth/dev-login",
      payload: { role: "admin" },
    });
    expect(remote.statusCode).toBe(404);
  });

  it("supports logout and drops the session", async () => {
    const member = await devLogin(ctx.app, "member");
    const logout = await ctx.app.inject({
      method: "POST",
      url: "/api/auth/logout",
      headers: { cookie: member.cookie },
    });
    expect(logout.statusCode).toBe(200);
    expect(logout.json<{ data: { ok: boolean } }>().data.ok).toBe(true);

    const me = await ctx.app.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: { cookie: member.cookie },
    });
    expect(me.json<{ data: { user: null } }>().data.user).toBeNull();
  });
});

describe("dev login disabled", () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestApp({ allowDevLogin: false });
  });

  afterAll(async () => {
    await ctx.close();
  });

  it("hides the dev-login endpoint and reports it as disabled", async () => {
    const response = await ctx.app.inject({
      method: "POST",
      url: "/api/auth/dev-login",
      payload: { role: "admin" },
    });
    expect(response.statusCode).toBe(404);
    const status = (
      await ctx.app.inject({ method: "GET", url: "/api/auth/status" })
    ).json<{ data: AuthStatus }>().data;
    expect(status.devLoginEnabled).toBe(false);
    expect(status.initialized).toBe(false);
  });
});

describe("setup wizard status and session", () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await ctx.close();
  });

  it("reports setup status for loopback and remote callers", async () => {
    const local = await ctx.app.inject({ method: "GET", url: "/api/setup" });
    expect(local.statusCode).toBe(200);
    const localStatus = local.json<{ data: SetupStatus }>().data;
    expect(localStatus.needsSetup).toBe(true);
    expect(localStatus.initialized).toBe(false);
    expect(localStatus.local).toBe(true);
    expect(localStatus.tokenRequired).toBe(false);
    expect(localStatus.access).toBe(true);
    expect(localStatus.devLoginEnabled).toBe(true);
    expect(localStatus.providers.map((provider) => provider.id)).toEqual(PROVIDER_IDS);
    expect(localStatus.definitions).toHaveLength(PROVIDER_IDS.length);
    const github = localStatus.definitions.find((definition) => definition.id === "github")!;
    expect(github.fields.map((field) => field.key)).toEqual(["clientId", "clientSecret"]);
    expect(github.fields.every((field) => typeof field.label === "string")).toBe(true);

    const remote = await remoteInject(ctx.app, { method: "GET", url: "/api/setup" });
    const remoteStatus = remote.json<{ data: SetupStatus }>().data;
    expect(remoteStatus.local).toBe(false);
    expect(remoteStatus.tokenRequired).toBe(true);
    expect(remoteStatus.access).toBe(false);
    expect(remoteStatus.devLoginEnabled).toBe(false);

    const localSession = await ctx.app.inject({
      method: "GET",
      url: "/api/auth/setup-session",
    });
    expect(localSession.json<{ data: { required: boolean } }>().data.required).toBe(false);
    const remoteSession = await remoteInject(ctx.app, {
      method: "GET",
      url: "/api/auth/setup-session",
    });
    expect(remoteSession.json<{ data: { required: boolean } }>().data.required).toBe(true);
  });

  it("lets local callers open a setup session", async () => {
    const response = await ctx.app.inject({
      method: "POST",
      url: "/api/setup/session",
      payload: {},
    });
    expect(response.statusCode).toBe(200);
    expect(response.json<{ data: { ok: boolean; local: boolean } }>().data).toMatchObject({
      ok: true,
      local: true,
    });
    expect(cookieValue(response, "malsa_setup")).toBeTruthy();
  });

  it("accepts a configured setup-token override for remote callers", async () => {
    const override = await createTestApp({ setupToken: "fixed-override-token" });
    try {
      const accepted = await remoteInject(override.app, {
        method: "POST",
        url: "/api/setup/session",
        payload: { token: "fixed-override-token" },
      });
      expect(accepted.statusCode).toBe(200);
      expect(accepted.json<{ data: { local: boolean } }>().data.local).toBe(false);

      const rejected = await remoteInject(override.app, {
        method: "POST",
        url: "/api/setup/session",
        payload: { token: "wrong-token" },
      });
      expect(rejected.statusCode).toBe(403);
    } finally {
      await override.close();
    }
  });

  it("requires the on-disk token for remote sessions and provider setup", async () => {
    const token = readFileSync(path.join(ctx.dir, "setup-token"), "utf8").trim();
    expect(token.length).toBeGreaterThanOrEqual(20);

    const missing = await remoteInject(ctx.app, {
      method: "POST",
      url: "/api/setup/session",
      payload: {},
    });
    expect(missing.statusCode).toBe(403);

    const wrong = await remoteInject(ctx.app, {
      method: "POST",
      url: "/api/setup/session",
      payload: { token: "definitely-not-the-token" },
    });
    expect(wrong.statusCode).toBe(403);

    const accepted = await remoteInject(ctx.app, {
      method: "POST",
      url: "/api/setup/session",
      payload: { token },
    });
    expect(accepted.statusCode).toBe(200);
    expect(accepted.json<{ data: { ok: boolean; local: boolean } }>().data.local).toBe(false);
    const setupCookie = cookieHeader(accepted, "malsa_setup");
    expect(setupCookie).toBeTruthy();

    const withoutCookie = await remoteInject(ctx.app, {
      method: "PUT",
      url: "/api/setup/providers",
      payload: { provider: "github", enabled: true, clientId: "gh-id", clientSecret: "gh-secret" },
    });
    expect(withoutCookie.statusCode).toBe(403);

    const stored = await remoteInject(ctx.app, {
      method: "PUT",
      url: "/api/setup/providers",
      headers: { cookie: setupCookie! },
      payload: { provider: "github", enabled: true, clientId: "gh-id", clientSecret: "gh-secret" },
    });
    expect(stored.statusCode).toBe(200);
    expect(stored.body).not.toContain("gh-secret");
    const providers = stored.json<{ data: { providers: SetupStatus["providers"] } }>().data
      .providers;
    expect(providers.find((provider) => provider.id === "github")).toMatchObject({
      enabled: true,
      configured: true,
    });

    const status = await remoteInject(ctx.app, {
      method: "GET",
      url: "/api/setup",
      headers: { cookie: setupCookie! },
    });
    const statusData = status.json<{ data: SetupStatus }>().data;
    expect(statusData.access).toBe(true);
    expect(statusData.providers.find((provider) => provider.id === "github")?.configured).toBe(
      true,
    );

    const encrypted = ctx.store.getStoredProvider("github")?.clientSecretEncrypted;
    expect(encrypted).toBeTruthy();
    expect(encrypted).not.toBe("gh-secret");

    const invalid = await ctx.app.inject({
      method: "PUT",
      url: "/api/setup/providers",
      payload: { provider: "myspace", enabled: true },
    });
    expect(invalid.statusCode).toBe(400);

    const missingCredentials = await ctx.app.inject({
      method: "PUT",
      url: "/api/setup/providers",
      payload: {
        provider: "apple",
        enabled: true,
        servicesId: "services-id",
        teamId: "team-id",
        keyId: "key-id",
      },
    });
    expect(missingCredentials.statusCode).toBe(400);
    expect(
      missingCredentials.json<{ error: { message: string } }>().error.message,
    ).toContain("必填");
  });
});

describe("setup locks after initialization", () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestApp();
    await devLogin(ctx.app, "admin");
  });

  afterAll(async () => {
    await ctx.close();
  });

  it("rejects further setup mutations once an admin exists", async () => {
    const session = await ctx.app.inject({
      method: "POST",
      url: "/api/setup/session",
      payload: {},
    });
    expect(session.statusCode).toBe(403);

    const providers = await ctx.app.inject({
      method: "PUT",
      url: "/api/setup/providers",
      payload: { provider: "google", enabled: true, clientId: "g", clientSecret: "s" },
    });
    expect(providers.statusCode).toBe(403);

    const status = await ctx.app.inject({ method: "GET", url: "/api/setup" });
    const data = status.json<{ data: SetupStatus }>().data;
    expect(data.needsSetup).toBe(false);
    expect(data.initialized).toBe(true);
    expect(data.access).toBe(false);

    const setupSession = await ctx.app.inject({
      method: "GET",
      url: "/api/auth/setup-session",
    });
    expect(
      setupSession.json<{ data: { initialized: boolean } }>().data.initialized,
    ).toBe(true);
  });
});

describe("admin auth providers", () => {
  let ctx: TestContext;
  let adminCookie: string;
  let memberCookie: string;

  beforeAll(async () => {
    ctx = await createTestApp();
    adminCookie = (await devLogin(ctx.app, "admin")).cookie;
    memberCookie = (await devLogin(ctx.app, "member")).cookie;
  });

  afterAll(async () => {
    await ctx.close();
  });

  it("requires admin and never returns provider secrets", async () => {
    const anonymous = await ctx.app.inject({
      method: "GET",
      url: "/api/admin/auth/providers",
    });
    expect(anonymous.statusCode).toBe(401);

    const member = await ctx.app.inject({
      method: "GET",
      url: "/api/admin/auth/providers",
      headers: { cookie: memberCookie },
    });
    expect(member.statusCode).toBe(403);

    const memberWrite = await ctx.app.inject({
      method: "PUT",
      url: "/api/admin/auth/providers",
      headers: { cookie: memberCookie },
      payload: { provider: "github", enabled: true, clientId: "x", clientSecret: "y" },
    });
    expect(memberWrite.statusCode).toBe(403);

    const admin = await ctx.app.inject({
      method: "GET",
      url: "/api/admin/auth/providers",
      headers: { cookie: adminCookie },
    });
    expect(admin.statusCode).toBe(200);
    const payload = admin.json<{ data: AdminAuthProvidersPayload }>().data;
    expect(payload.providers.map((provider) => provider.id)).toEqual(PROVIDER_IDS);
    expect(payload.definitions).toHaveLength(PROVIDER_IDS.length);
    expect(payload.publicOrigin).toBe("");
    expect(payload.providers.every((provider) => !provider.configured)).toBe(true);

    const saved = await ctx.app.inject({
      method: "PUT",
      url: "/api/admin/auth/providers",
      headers: { cookie: adminCookie },
      payload: {
        provider: "github",
        enabled: true,
        clientId: "gh-client",
        clientSecret: "gh-super-secret",
      },
    });
    expect(saved.statusCode).toBe(200);
    expect(saved.body).not.toContain("gh-super-secret");
    const savedPayload = saved.json<{ data: AdminAuthProvidersPayload }>().data;
    const github = savedPayload.providers.find((provider) => provider.id === "github")!;
    expect(github).toMatchObject({
      enabled: true,
      configured: true,
      clientId: "gh-client",
      hasSecret: true,
    });

    const reread = await ctx.app.inject({
      method: "GET",
      url: "/api/admin/auth/providers",
      headers: { cookie: adminCookie },
    });
    const rereadGithub = reread
      .json<{ data: AdminAuthProvidersPayload }>()
      .data.providers.find((provider) => provider.id === "github")!;
    expect(rereadGithub.clientId).toBe("gh-client");
    expect(rereadGithub.hasSecret).toBe(true);
    expect(reread.body).not.toContain("gh-super-secret");

    // Saving a blank secret keeps the stored one, but the client id is updated.
    const kept = await ctx.app.inject({
      method: "PUT",
      url: "/api/admin/auth/providers",
      headers: { cookie: adminCookie },
      payload: { provider: "github", enabled: true, clientId: "gh-client-2", clientSecret: "" },
    });
    expect(kept.statusCode).toBe(200);
    expect(runtimeConfigFor(ctx.config, ctx.store, "github")).toMatchObject({
      clientId: "gh-client-2",
      clientSecret: "gh-super-secret",
    });

    const invalid = await ctx.app.inject({
      method: "PUT",
      url: "/api/admin/auth/providers",
      headers: { cookie: adminCookie },
      payload: { provider: "myspace", enabled: true },
    });
    expect(invalid.statusCode).toBe(400);

    // Required credentials are validated as a request error, not a 500.
    const incomplete = await ctx.app.inject({
      method: "PUT",
      url: "/api/admin/auth/providers",
      headers: { cookie: adminCookie },
      payload: { provider: "google", enabled: true, clientId: "google-client" },
    });
    expect(incomplete.statusCode).toBe(400);
    expect(
      incomplete.json<{ error: { message: string } }>().error.message,
    ).toContain("必填");
  });
});

describe("account management", () => {
  let ctx: TestContext;
  let memberCookie: string;
  let memberId: number;

  beforeAll(async () => {
    ctx = await createTestApp();
    const member = await devLogin(ctx.app, "member");
    memberCookie = member.cookie;
    memberId = member.user.id;
  });

  afterAll(async () => {
    await ctx.close();
  });

  it("requires login and returns the account with linked providers", async () => {
    const anonymous = await ctx.app.inject({ method: "GET", url: "/api/account" });
    expect(anonymous.statusCode).toBe(401);

    const response = await ctx.app.inject({
      method: "GET",
      url: "/api/account",
      headers: { cookie: memberCookie },
    });
    expect(response.statusCode).toBe(200);
    const payload = response.json<{ data: AccountPayload }>().data;
    expect(payload.account.displayName).toBe("Dev Member");
    expect(payload.account.role).toBe("member");
    expect(payload.providers).toEqual([]);
  });

  it("updates display name, bio and avatar url with validation", async () => {
    const invalid = await ctx.app.inject({
      method: "PUT",
      url: "/api/account",
      headers: { cookie: memberCookie },
      payload: { displayName: "  ", bio: "", avatarUrl: "" },
    });
    expect(invalid.statusCode).toBe(400);
    expect(
      invalid.json<{ error: { fields?: Record<string, string> } }>().error.fields?.displayName,
    ).toBeTruthy();

    const updated = await ctx.app.inject({
      method: "PUT",
      url: "/api/account",
      headers: { cookie: memberCookie },
      payload: { displayName: "测试成员", bio: "一段自我介绍", avatarUrl: "" },
    });
    expect(updated.statusCode).toBe(200);
    const account = updated.json<{ data: AccountPayload }>().data.account;
    expect(account.displayName).toBe("测试成员");
    expect(account.bio).toBe("一段自我介绍");

    const me = await ctx.app.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: { cookie: memberCookie },
    });
    expect(me.json<{ data: { user: AccountProfile } }>().data.user.displayName).toBe(
      "测试成员",
    );

    const unsafeAvatar = await ctx.app.inject({
      method: "PUT",
      url: "/api/account",
      headers: { cookie: memberCookie },
      payload: { displayName: "测试成员", bio: "", avatarUrl: "javascript:alert(1)" },
    });
    expect(unsafeAvatar.statusCode).toBe(400);
  });

  it("uploads an avatar image and serves it back", async () => {
    const body = multipartBody({
      filename: "avatar.png",
      contentType: "image/png",
      content: PNG_BYTES,
    });
    const uploaded = await ctx.app.inject({
      method: "POST",
      url: "/api/account/avatar",
      headers: { cookie: memberCookie, ...body.headers },
      payload: body.payload,
    });
    expect(uploaded.statusCode).toBe(200);
    const result = uploaded.json<{ data: UploadResult & { account: AccountProfile } }>().data;
    expect(result.url).toMatch(/^\/uploads\/[a-f0-9]{24}\.png$/);
    expect(result.account.avatarUrl).toBe(result.url);

    const file = await ctx.app.inject({ method: "GET", url: result.url });
    expect(file.statusCode).toBe(200);
    expect(file.rawPayload.equals(PNG_BYTES)).toBe(true);

    const notAnImage = multipartBody({
      filename: "note.txt",
      contentType: "text/plain",
      content: Buffer.from("definitely not an image"),
    });
    const rejected = await ctx.app.inject({
      method: "POST",
      url: "/api/account/avatar",
      headers: { cookie: memberCookie, ...notAnImage.headers },
      payload: notAnImage.payload,
    });
    expect(rejected.statusCode).toBe(400);
  });

  it("links providers and refuses to unlink the last one", async () => {
    ctx.store.linkOAuthAccount(memberId, oauthProfile("github", "gh-member"));
    const linked = await ctx.app.inject({
      method: "GET",
      url: "/api/account",
      headers: { cookie: memberCookie },
    });
    expect(
      linked.json<{ data: AccountPayload }>().data.providers.map((provider) => provider.provider),
    ).toEqual(["github"]);

    const onlyGithub = createAccountSession(ctx, {
      displayName: "Only GitHub",
      role: "member",
      profile: oauthProfile("github", "gh-only"),
    });
    const last = await ctx.app.inject({
      method: "DELETE",
      url: "/api/account/providers/github",
      headers: { cookie: onlyGithub.cookie },
    });
    expect(last.statusCode).toBe(403);
    expect(last.json<{ error: { message: string } }>().error.message).toContain("至少");

    const unsupported = await ctx.app.inject({
      method: "DELETE",
      url: "/api/account/providers/myspace",
      headers: { cookie: memberCookie },
    });
    expect(unsupported.statusCode).toBe(404);

    ctx.store.linkOAuthAccount(memberId, oauthProfile("x", "x-member", { email: null }));
    ctx.store.linkOAuthAccount(memberId, oauthProfile("google", "google-member"));

    const notLinked = await ctx.app.inject({
      method: "DELETE",
      url: "/api/account/providers/github",
      headers: { cookie: memberCookie },
    });
    expect(notLinked.statusCode).toBe(200);
    expect(notLinked.json<{ data: { label: string } }>().data.label).toBe("GitHub");

    const removed = await ctx.app.inject({
      method: "DELETE",
      url: "/api/account/providers/x",
      headers: { cookie: memberCookie },
    });
    expect(removed.statusCode).toBe(200);
    const remaining = (
      await ctx.app.inject({
        method: "GET",
        url: "/api/account",
        headers: { cookie: memberCookie },
      })
    ).json<{ data: AccountPayload }>().data.providers;
    expect(remaining.map((provider) => provider.provider)).toEqual(["google"]);
  });
});

describe("admin authorization guards", () => {
  let ctx: TestContext;
  let memberCookie: string;

  beforeAll(async () => {
    ctx = await createTestApp();
    memberCookie = (await devLogin(ctx.app, "member")).cookie;
  });

  afterAll(async () => {
    await ctx.close();
  });

  it("returns 401 for anonymous admin calls", async () => {
    for (const [method, url] of [
      ["GET", "/api/admin/stats"],
      ["GET", "/api/admin/posts"],
      ["PUT", "/api/admin/settings"],
    ] as const) {
      const response = await ctx.app.inject({ method, url, payload: {} });
      expect(response.statusCode).toBe(401);
    }
  });

  it("returns 403 for members on admin calls", async () => {
    for (const [method, url] of [
      ["GET", "/api/admin/stats"],
      ["GET", "/api/admin/comments"],
      ["POST", "/api/admin/posts"],
    ] as const) {
      const response = await ctx.app.inject({
        method,
        url,
        headers: { cookie: memberCookie },
        payload: method === "GET" ? undefined : { title: "nope" },
      });
      expect(response.statusCode).toBe(403);
    }
  });

  it("keeps admin comment endpoints authorized", async () => {
    const anonymousList = await ctx.app.inject({
      method: "GET",
      url: "/api/admin/comments",
    });
    expect(anonymousList.statusCode).toBe(401);

    const memberList = await ctx.app.inject({
      method: "GET",
      url: "/api/admin/comments",
      headers: { cookie: memberCookie },
    });
    expect(memberList.statusCode).toBe(403);

    const anonymous = await ctx.app.inject({
      method: "POST",
      url: "/api/admin/comments/1/reply",
      payload: { content: "nope" },
    });
    expect(anonymous.statusCode).toBe(401);

    const reply = await ctx.app.inject({
      method: "POST",
      url: "/api/admin/comments/1/reply",
      headers: { cookie: memberCookie },
      payload: { content: "nope" },
    });
    expect(reply.statusCode).toBe(403);
  });
});
