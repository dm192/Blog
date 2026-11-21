import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { OAuthProfile } from "@malsa/shared";
import { loadConfig, type Config } from "../src/config.js";
import { openDatabase } from "../src/db.js";
import {
  buildAuthorizationUrl,
  createOAuthState,
  exchangeCodeForProfile,
  type OAuthStateData,
} from "../src/oauth/flow.js";
import type { ProviderRuntimeConfig } from "../src/oauth/providers.js";
import {
  providerAdminViews,
  providerInfos,
  runtimeConfigFor,
  saveProviderInput,
} from "../src/oauth/registry.js";
import {
  clearSetupToken,
  getSetupToken,
  isLoopbackIp,
  providerSecretBox,
  safeEqual,
  setupTokenPath,
} from "../src/oauth/security.js";
import { createStore } from "../src/store.js";

type FetchHandler = (url: URL, init: RequestInit) => Response | Promise<Response>;

function stubFetch(handler: FetchHandler) {
  const mock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url =
      typeof input === "string"
        ? new URL(input)
        : input instanceof URL
          ? input
          : new URL(input.url);
    return handler(url, init ?? {});
  });
  vi.stubGlobal("fetch", mock);
  return mock;
}

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function githubRuntime(): ProviderRuntimeConfig {
  return { provider: "github", clientId: "gh-client", clientSecret: "gh-secret", extra: {} };
}

function xRuntime(): ProviderRuntimeConfig {
  return { provider: "x", clientId: "x-client", clientSecret: "x-secret", extra: {} };
}

function oauthState(provider: OAuthStateData["provider"]): OAuthStateData {
  return createOAuthState({
    provider,
    flow: "login",
    redirectUri: `http://localhost:8787/api/auth/oauth/${provider}/callback`,
    returnTo: "/",
  });
}

function unitConfig(dir: string, overrides: Partial<Config> = {}): Config {
  return loadConfig({
    rootDir: dir,
    dbPath: path.join(dir, "unit.db"),
    uploadDir: path.join(dir, "uploads"),
    seedMode: "none",
    seedOnEmpty: false,
    allowDevLogin: false,
    rateLimitEnabled: false,
    authSecret: "test-secret",
    setupToken: "",
    webOrigin: "",
    siteUrl: "",
    publicOrigin: "",
    serveWeb: false,
    production: false,
    ...overrides,
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("createOAuthState", () => {
  it("creates unique, expiring PKCE state", () => {
    const before = Date.now();
    const first = oauthState("github");
    const second = oauthState("github");

    expect(first.provider).toBe("github");
    expect(first.flow).toBe("login");
    expect(first.returnTo).toBe("/");
    expect(first.redirectUri).toContain("/api/auth/oauth/github/callback");
    expect(first.state).toMatch(/^[A-Za-z0-9_-]{20,}$/);
    expect(first.codeVerifier.length).toBeGreaterThanOrEqual(43);
    expect(first.nonce.length).toBeGreaterThanOrEqual(20);
    expect(first.state).not.toBe(second.state);
    expect(first.codeVerifier).not.toBe(second.codeVerifier);

    expect(first.expiresAt).toBeGreaterThan(before + 9 * 60 * 1000);
    expect(first.expiresAt).toBeLessThanOrEqual(before + 10 * 60 * 1000 + 2000);

    const setup = createOAuthState({
      provider: "google",
      flow: "setup",
      redirectUri: "http://localhost/callback",
      returnTo: "/admin",
    });
    expect(setup.flow).toBe("setup");
    expect(setup.returnTo).toBe("/admin");
  });
});

describe("buildAuthorizationUrl", () => {
  it("builds a GitHub authorization URL locally without network access", async () => {
    const fetchMock = stubFetch(() => {
      throw new Error("GitHub URL building must not fetch");
    });
    const state = oauthState("github");
    const url = new URL(await buildAuthorizationUrl(githubRuntime(), state));

    expect(url.origin).toBe("https://github.com");
    expect(url.pathname).toBe("/login/oauth/authorize");
    expect(url.searchParams.get("client_id")).toBe("gh-client");
    expect(url.searchParams.get("redirect_uri")).toBe(state.redirectUri);
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("scope")).toBe("read:user user:email");
    expect(url.searchParams.get("state")).toBe(state.state);
    expect(url.searchParams.get("code_challenge")).toBeNull();
    expect(url.searchParams.get("nonce")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("builds an X authorization URL with PKCE and no network access", async () => {
    const fetchMock = stubFetch(() => {
      throw new Error("X URL building must not fetch");
    });
    const state = oauthState("x");
    const url = new URL(await buildAuthorizationUrl(xRuntime(), state));

    expect(url.origin).toBe("https://twitter.com");
    expect(url.pathname).toBe("/i/oauth2/authorize");
    expect(url.searchParams.get("client_id")).toBe("x-client");
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("scope")).toBe("users.read");
    expect(url.searchParams.get("state")).toBe(state.state);
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("code_challenge")).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("builds a Microsoft authorization URL for the configured tenant with PKCE", async () => {
    const fetchMock = stubFetch(() => {
      throw new Error("Microsoft URL building must not fetch");
    });
    const state = oauthState("microsoft");
    const runtime: ProviderRuntimeConfig = {
      provider: "microsoft",
      clientId: "ms-client",
      clientSecret: "ms-secret",
      extra: { tenant: "contoso" },
    };
    const url = new URL(await buildAuthorizationUrl(runtime, state));

    expect(url.origin).toBe("https://login.microsoftonline.com");
    expect(url.pathname).toBe("/contoso/oauth2/v2.0/authorize");
    expect(url.searchParams.get("client_id")).toBe("ms-client");
    expect(url.searchParams.get("redirect_uri")).toBe(state.redirectUri);
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("code_challenge")).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("exchangeCodeForProfile (GitHub)", () => {
  it("maps the profile and prefers the primary verified email", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    stubFetch((url, init) => {
      calls.push({ url: url.href, init });
      if (url.pathname === "/login/oauth/access_token") {
        return jsonResponse({ access_token: "gh-access-token", token_type: "bearer" });
      }
      if (url.pathname === "/user/emails") {
        return jsonResponse([
          { email: "secondary@example.com", primary: false, verified: true },
          { email: "primary@example.com", primary: true, verified: true },
          { email: "unverified@example.com", primary: false, verified: false },
        ]);
      }
      return jsonResponse({
        id: 4242,
        login: "octocat",
        name: "Octo Cat",
        email: "public@example.com",
        avatar_url: "https://avatars.example/octocat.png",
      });
    });

    const state = oauthState("github");
    const profile = await exchangeCodeForProfile(githubRuntime(), state, {
      code: "gh-code",
      callbackUrl: new URL(`${state.redirectUri}?code=gh-code&state=${state.state}`),
    });

    expect(profile).toEqual({
      provider: "github",
      subject: "4242",
      email: "primary@example.com",
      emailVerified: true,
      name: "Octo Cat",
      username: "octocat",
      avatarUrl: "https://avatars.example/octocat.png",
    } satisfies OAuthProfile);

    expect(calls).toHaveLength(3);
    const tokenCall = calls[0]!;
    expect(tokenCall.url).toBe("https://github.com/login/oauth/access_token");
    expect(tokenCall.init.method).toBe("POST");
    const tokenBody = new URLSearchParams(String(tokenCall.init.body));
    expect(tokenBody.get("client_id")).toBe("gh-client");
    expect(tokenBody.get("client_secret")).toBe("gh-secret");
    expect(tokenBody.get("code")).toBe("gh-code");
    expect(tokenBody.get("redirect_uri")).toBe(state.redirectUri);

    const userCall = calls[1]!;
    expect(userCall.url).toBe("https://api.github.com/user");
    const headers = userCall.init.headers as Record<string, string>;
    expect(headers.authorization).toBe("Bearer gh-access-token");
    expect(calls[2]!.url).toBe("https://api.github.com/user/emails");
  });

  it("falls back to the public profile email when the email list cannot be read", async () => {
    stubFetch((url) => {
      if (url.pathname === "/login/oauth/access_token") {
        return jsonResponse({ access_token: "gh-access-token" });
      }
      if (url.pathname === "/user/emails") {
        return jsonResponse({ message: "forbidden" }, 403);
      }
      return jsonResponse({
        id: 7,
        login: "noreply",
        name: "",
        email: "public@example.com",
        avatar_url: "",
      });
    });

    const state = oauthState("github");
    const profile = await exchangeCodeForProfile(githubRuntime(), state, {
      code: "gh-code",
      callbackUrl: new URL(`${state.redirectUri}?code=gh-code&state=${state.state}`),
    });
    expect(profile.email).toBe("public@example.com");
    expect(profile.emailVerified).toBe(false);
    expect(profile.name).toBe("noreply");
  });

  it("rejects a token response without an access token", async () => {
    stubFetch(() => jsonResponse({ token_type: "bearer" }));
    const state = oauthState("github");
    await expect(
      exchangeCodeForProfile(githubRuntime(), state, {
        code: "gh-code",
        callbackUrl: new URL(`${state.redirectUri}?code=gh-code`),
      }),
    ).rejects.toThrow("access_token");
  });
});

describe("exchangeCodeForProfile (X)", () => {
  it("maps the X user payload and sends PKCE verifier and basic auth", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    stubFetch((url, init) => {
      calls.push({ url: url.href, init });
      if (url.pathname === "/2/oauth2/token") {
        return jsonResponse({ access_token: "x-access-token", token_type: "bearer" });
      }
      return jsonResponse({
        data: {
          id: "98765",
          name: "X Person",
          username: "xperson",
          profile_image_url: "https://img.example/xperson.png",
        },
      });
    });

    const state = oauthState("x");
    const profile = await exchangeCodeForProfile(xRuntime(), state, {
      code: "x-code",
      callbackUrl: new URL(`${state.redirectUri}?code=x-code&state=${state.state}`),
    });

    expect(profile).toEqual({
      provider: "x",
      subject: "98765",
      email: null,
      emailVerified: false,
      name: "X Person",
      username: "xperson",
      avatarUrl: "https://img.example/xperson.png",
    } satisfies OAuthProfile);

    expect(calls).toHaveLength(2);
    const tokenCall = calls[0]!;
    expect(tokenCall.url).toBe("https://api.x.com/2/oauth2/token");
    expect(tokenCall.init.method).toBe("POST");
    const tokenBody = new URLSearchParams(String(tokenCall.init.body));
    expect(tokenBody.get("grant_type")).toBe("authorization_code");
    expect(tokenBody.get("code")).toBe("x-code");
    expect(tokenBody.get("code_verifier")).toBe(state.codeVerifier);
    expect(tokenBody.get("client_id")).toBe("x-client");
    const headers = tokenCall.init.headers as Record<string, string>;
    expect(headers.authorization).toBe(
      `Basic ${Buffer.from("x-client:x-secret").toString("base64")}`,
    );

    const userCall = calls[1]!;
    expect(userCall.url).toContain("https://api.x.com/2/users/me");
    expect(userCall.url).toContain("user.fields=profile_image_url");
  });
});

describe("exchangeCodeForProfile (Microsoft)", () => {
  it("exchanges the code against the tenant token endpoint and maps Graph userinfo", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    stubFetch((url, init) => {
      calls.push({ url: url.href, init });
      if (url.pathname.endsWith("/oauth2/v2.0/token")) {
        return jsonResponse({ access_token: "ms-access-token", token_type: "Bearer" });
      }
      return jsonResponse({
        sub: "ms-subject-1",
        name: "MS Person",
        email: "ms@example.com",
        preferred_username: "ms@example.com",
        picture: "https://img.example/ms.png",
      });
    });

    const state = oauthState("microsoft");
    const profile = await exchangeCodeForProfile(
      {
        provider: "microsoft",
        clientId: "ms-client",
        clientSecret: "ms-secret",
        extra: { tenant: "contoso" },
      },
      state,
      {
        code: "ms-code",
        callbackUrl: new URL(`${state.redirectUri}?code=ms-code&state=${state.state}`),
      },
    );

    expect(profile).toEqual({
      provider: "microsoft",
      subject: "ms-subject-1",
      email: "ms@example.com",
      // Microsoft email claims are not trusted for automatic account linking.
      emailVerified: false,
      name: "MS Person",
      username: "ms@example.com",
      avatarUrl: "https://img.example/ms.png",
    } satisfies OAuthProfile);

    expect(calls).toHaveLength(2);
    const tokenCall = calls[0]!;
    expect(tokenCall.url).toBe(
      "https://login.microsoftonline.com/contoso/oauth2/v2.0/token",
    );
    const tokenBody = new URLSearchParams(String(tokenCall.init.body));
    expect(tokenBody.get("grant_type")).toBe("authorization_code");
    expect(tokenBody.get("client_id")).toBe("ms-client");
    expect(tokenBody.get("client_secret")).toBe("ms-secret");
    expect(tokenBody.get("code_verifier")).toBe(state.codeVerifier);

    const userCall = calls[1]!;
    expect(userCall.url).toBe("https://graph.microsoft.com/oidc/userinfo");
    const headers = userCall.init.headers as Record<string, string>;
    expect(headers.authorization).toBe("Bearer ms-access-token");
  });
});

describe("setup token and security helpers", () => {
  it("generates, persists and compares the setup token", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "malsa-setup-token-"));
    try {
      const config = unitConfig(dir, { dbPath: path.join(dir, "tokens.db") });
      const token = getSetupToken(config);
      expect(token).toMatch(/^[A-Za-z0-9_-]{20,}$/);
      expect(readFileSync(setupTokenPath(config), "utf8").trim()).toBe(token);
      expect(getSetupToken(config)).toBe(token);

      expect(safeEqual(token!, token!)).toBe(true);
      expect(safeEqual(token!, `${token!}x`)).toBe(false);
      expect(safeEqual(token!, "short")).toBe(false);

      const overrideDir = path.join(dir, "override");
      const override = unitConfig(overrideDir, {
        dbPath: path.join(overrideDir, "override.db"),
        setupToken: "fixed-local-token",
      });
      expect(getSetupToken(override)).toBe("fixed-local-token");
      // An explicit config token never touches the setup-token file.
      expect(existsSync(setupTokenPath(override))).toBe(false);
      clearSetupToken(override);
      expect(existsSync(setupTokenPath(override))).toBe(false);

      clearSetupToken(config);
      expect(existsSync(setupTokenPath(config))).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("recognizes loopback addresses", () => {
    expect(isLoopbackIp("127.0.0.1")).toBe(true);
    expect(isLoopbackIp("::1")).toBe(true);
    expect(isLoopbackIp("::ffff:127.0.0.1")).toBe(true);
    expect(isLoopbackIp("localhost")).toBe(true);
    expect(isLoopbackIp("8.8.8.8")).toBe(false);
    expect(isLoopbackIp("192.168.1.10")).toBe(false);
    expect(isLoopbackIp(undefined)).toBe(false);
  });
});

describe("provider configuration encryption", () => {
  it("round-trips provider secrets through encrypted storage", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "malsa-providers-"));
    const db = openDatabase(":memory:");
    try {
      const store = createStore(db);
      const config = unitConfig(dir);

      saveProviderInput(config, store, {
        provider: "github",
        enabled: true,
        clientId: "gh-client",
        clientSecret: "top-secret-value",
        tenant: "",
        teamId: "",
        keyId: "",
        privateKey: "",
        servicesId: "",
      });

      const row = store.getStoredProvider("github")!;
      expect(row.enabled).toBe(true);
      expect(row.clientSecretEncrypted).toBeTruthy();
      expect(row.clientSecretEncrypted).not.toBe("top-secret-value");
      expect(
        providerSecretBox(config, "github").open(row.clientSecretEncrypted),
      ).toBe("top-secret-value");

      expect(runtimeConfigFor(config, store, "github")).toMatchObject({
        provider: "github",
        clientId: "gh-client",
        clientSecret: "top-secret-value",
        extra: {},
      });

      // A blank secret means "keep the existing secret".
      saveProviderInput(config, store, {
        provider: "github",
        enabled: true,
        clientId: "gh-client-2",
        clientSecret: "",
        tenant: "",
        teamId: "",
        keyId: "",
        privateKey: "",
        servicesId: "",
      });
      const kept = runtimeConfigFor(config, store, "github")!;
      expect(kept.clientId).toBe("gh-client-2");
      expect(kept.clientSecret).toBe("top-secret-value");

      const infos = providerInfos(config, store);
      expect(infos.find((info) => info.id === "github")).toMatchObject({
        enabled: true,
        configured: true,
      });
      expect(infos.find((info) => info.id === "google")).toMatchObject({
        enabled: false,
        configured: false,
      });

      const adminView = providerAdminViews(config, store).find(
        (view) => view.id === "github",
      )!;
      expect(adminView).toMatchObject({ clientId: "gh-client-2", hasSecret: true });
      expect(JSON.stringify(adminView)).not.toContain("top-secret-value");

      // Non-required secrets can stay empty (X only requires a client id).
      saveProviderInput(config, store, {
        provider: "x",
        enabled: true,
        clientId: "x-client",
        clientSecret: "",
        tenant: "",
        teamId: "",
        keyId: "",
        privateKey: "",
        servicesId: "",
      });
      expect(runtimeConfigFor(config, store, "x")).toMatchObject({
        clientId: "x-client",
        clientSecret: "",
      });

      // Microsoft stores its tenant in the encrypted extra blob.
      saveProviderInput(config, store, {
        provider: "microsoft",
        enabled: false,
        clientId: "ms-client",
        clientSecret: "ms-secret",
        tenant: "contoso",
        teamId: "",
        keyId: "",
        privateKey: "",
        servicesId: "",
      });
      const microsoft = runtimeConfigFor(config, store, "microsoft")!;
      expect(microsoft.extra.tenant).toBe("contoso");
      expect(microsoft.clientSecret).toBe("ms-secret");
      expect(
        providerSecretBox(config, "microsoft").open(
          store.getStoredProvider("microsoft")!.extraEncrypted,
        ),
      ).toContain("contoso");

      // Required fields are enforced before anything is persisted.
      expect(() =>
        saveProviderInput(config, store, {
          provider: "google",
          enabled: true,
          clientId: "g-client",
          clientSecret: "",
          tenant: "",
          teamId: "",
          keyId: "",
          privateKey: "",
          servicesId: "",
        }),
      ).toThrow("必填");
      expect(store.getStoredProvider("google")).toBeNull();
      expect(runtimeConfigFor(config, store, "google")).toBeNull();
    } finally {
      db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
