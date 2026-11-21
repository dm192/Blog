import type { OAuthProfile, OAuthProvider } from "@malsa/shared";
import { randomBytes } from "node:crypto";
import * as oauth from "oauth4webapi";
import {
  PROVIDER_DEFINITIONS,
  issuerFor,
  type ProviderRuntimeConfig,
} from "./providers.js";

export type OAuthFlow = "login" | "setup" | "link";

export interface OAuthStateData {
  provider: OAuthProvider;
  flow: OAuthFlow;
  /** Set for `flow=link`: the account that initiated the link. */
  accountId?: number;
  state: string;
  codeVerifier: string;
  nonce: string;
  redirectUri: string;
  returnTo: string;
  expiresAt: number;
}

interface DiscoveryEntry {
  server: oauth.AuthorizationServer;
  expiresAt: number;
}

const discoveryCache = new Map<string, DiscoveryEntry>();
const DISCOVERY_TTL_MS = 60 * 60 * 1000;

export function createOAuthState(args: {
  provider: OAuthProvider;
  flow: OAuthFlow;
  redirectUri: string;
  returnTo: string;
}): OAuthStateData {
  return {
    provider: args.provider,
    flow: args.flow,
    state: randomBytes(24).toString("base64url"),
    codeVerifier: oauth.generateRandomCodeVerifier(),
    nonce: oauth.generateRandomNonce(),
    redirectUri: args.redirectUri,
    returnTo: args.returnTo,
    expiresAt: Date.now() + 10 * 60 * 1000,
  };
}

async function discover(runtime: ProviderRuntimeConfig): Promise<oauth.AuthorizationServer> {
  const def = PROVIDER_DEFINITIONS[runtime.provider];
  const issuer = issuerFor(def, runtime.extra);
  const cached = discoveryCache.get(issuer.href);
  if (cached && cached.expiresAt > Date.now()) return cached.server;
  const response = await oauth.discoveryRequest(issuer, {
    signal: AbortSignal.timeout(12_000),
  });
  const server = await oauth.processDiscoveryResponse(issuer, response);
  discoveryCache.set(issuer.href, {
    server,
    expiresAt: Date.now() + DISCOVERY_TTL_MS,
  });
  return server;
}

function clientFor(runtime: ProviderRuntimeConfig): oauth.Client {
  return { client_id: runtime.clientId };
}

async function clientSecretJwt(runtime: ProviderRuntimeConfig): Promise<string> {
  const { createSign } = await import("node:crypto");
  const { teamId, keyId, privateKey, servicesId } = runtime.extra;
  if (!teamId || !keyId || !privateKey) {
    throw new Error("Apple 配置缺少 Team ID / Key ID / Private Key");
  }
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: "ES256", kid: keyId, typ: "JWT" };
  const payload = {
    iss: teamId,
    iat: now,
    exp: now + 300,
    aud: "https://appleid.apple.com",
    sub: servicesId || runtime.clientId,
  };
  const encode = (value: unknown) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const signingInput = `${encode(header)}.${encode(payload)}`;
  const signer = createSign("sha256");
  signer.update(signingInput);
  signer.end();
  const signature = signer.sign({ key: privateKey, dsaEncoding: "ieee-p1363" });
  return `${signingInput}.${signature.toString("base64url")}`;
}

async function clientAuthFor(
  runtime: ProviderRuntimeConfig,
): Promise<oauth.ClientAuth> {
  if (runtime.provider === "apple") {
    return oauth.ClientSecretPost(await clientSecretJwt(runtime));
  }
  if (runtime.clientSecret) return oauth.ClientSecretPost(runtime.clientSecret);
  return oauth.None();
}

export async function buildAuthorizationUrl(
  runtime: ProviderRuntimeConfig,
  state: OAuthStateData,
): Promise<string> {
  const def = PROVIDER_DEFINITIONS[runtime.provider];
  if (def.kind === "oidc") {
    const server = await discover(runtime);
    if (!server.authorization_endpoint) throw new Error(`${def.label} 缺少授权端点`);
    const url = new URL(server.authorization_endpoint);
    const challenge = await oauth.calculatePKCECodeChallenge(state.codeVerifier);
    url.searchParams.set("client_id", runtime.clientId);
    url.searchParams.set("redirect_uri", state.redirectUri);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", def.scopes.join(" "));
    url.searchParams.set("state", state.state);
    url.searchParams.set("nonce", state.nonce);
    url.searchParams.set("code_challenge", challenge);
    url.searchParams.set("code_challenge_method", "S256");
    if (def.responseMode) url.searchParams.set("response_mode", def.responseMode);
    return url.href;
  }

  const url =
    runtime.provider === "microsoft"
      ? microsoftEndpoints(runtime.extra).authorization
      : new URL(def.authorizationEndpoint!);
  url.searchParams.set("client_id", runtime.clientId);
  url.searchParams.set("redirect_uri", state.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", def.scopes.join(" "));
  url.searchParams.set("state", state.state);
  if (runtime.provider === "x" || runtime.provider === "microsoft") {
    const challenge = await oauth.calculatePKCECodeChallenge(state.codeVerifier);
    url.searchParams.set("code_challenge", challenge);
    url.searchParams.set("code_challenge_method", "S256");
  }
  return url.href;
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function normalizeEmailVerified(value: unknown): boolean {
  return value === true || value === "true" || value === 1 || value === "1";
}

function profileFromClaims(
  provider: OAuthProvider,
  subject: string,
  claims: Record<string, unknown>,
  userInfo?: Record<string, unknown>,
): OAuthProfile {
  const email = asString(claims.email) || asString(userInfo?.email) || null;
  const name =
    asString(claims.name) ||
    asString(claims.display_name) ||
    asString(userInfo?.name) ||
    asString(claims.preferred_username) ||
    (email ? email.split("@")[0]! : "");
  const username =
    asString(claims.preferred_username) ||
    asString(claims.username) ||
    asString(userInfo?.username) ||
    null;
  return {
    provider,
    subject,
    email,
    emailVerified: normalizeEmailVerified(claims.email_verified ?? userInfo?.email_verified),
    name: name || username || `${provider} 用户`,
    username,
    avatarUrl: asString(claims.picture) || asString(userInfo?.picture) || "",
  };
}

function microsoftEndpoints(extra: ProviderRuntimeConfig["extra"]): {
  authorization: URL;
  token: URL;
} {
  const tenant = (extra.tenant || "common").trim() || "common";
  const base = `https://login.microsoftonline.com/${encodeURIComponent(tenant)}/oauth2/v2.0`;
  return {
    authorization: new URL(`${base}/authorize`),
    token: new URL(`${base}/token`),
  };
}

async function fetchJson(url: URL, init: RequestInit): Promise<Record<string, unknown>> {
  const response = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(12_000),
    headers: {
      accept: "application/json",
      "user-agent": "malsa-blog-oauth/1.0",
      ...(init.headers ?? {}),
    },
  });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`${url.host} 返回 ${response.status}: ${text.slice(0, 200)}`);
  }
  return (await response.json()) as Record<string, unknown>;
}

async function exchangeGithub(
  runtime: ProviderRuntimeConfig,
  state: OAuthStateData,
  code: string,
): Promise<OAuthProfile> {
  const def = PROVIDER_DEFINITIONS.github;
  const body = new URLSearchParams({
    client_id: runtime.clientId,
    client_secret: runtime.clientSecret,
    code,
    redirect_uri: state.redirectUri,
  });
  const token = await fetchJson(new URL(def.tokenEndpoint!), {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  const accessToken = asString(token.access_token);
  if (!accessToken) throw new Error("GitHub 没有返回 access_token");
  const headers = { authorization: `Bearer ${accessToken}` };
  const user = await fetchJson(new URL(def.userInfoEndpoint!), { headers });
  let email = asString(user.email) || null;
  let emailVerified = false;
  try {
    const emails = (await fetchJson(new URL("https://api.github.com/user/emails"), {
      headers,
    })) as unknown as Array<Record<string, unknown>>;
    const list = Array.isArray(emails) ? emails : [];
    const preferred =
      list.find((item) => item.primary === true && item.verified === true) ??
      list.find((item) => item.verified === true);
    if (preferred) {
      email = asString(preferred.email) || email;
      emailVerified = true;
    }
  } catch {
    /* email scope may be denied; fall back to the public profile email */
  }
  const subject = String(user.id ?? "");
  if (!subject) throw new Error("GitHub 用户信息缺少 id");
  return {
    provider: "github",
    subject,
    email,
    emailVerified,
    name: asString(user.name) || asString(user.login) || "GitHub 用户",
    username: asString(user.login) || null,
    avatarUrl: asString(user.avatar_url),
  };
}

async function exchangeX(
  runtime: ProviderRuntimeConfig,
  state: OAuthStateData,
  code: string,
): Promise<OAuthProfile> {
  const def = PROVIDER_DEFINITIONS.x;
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: state.redirectUri,
    code_verifier: state.codeVerifier,
    client_id: runtime.clientId,
  });
  const headers: Record<string, string> = {
    "content-type": "application/x-www-form-urlencoded",
  };
  if (runtime.clientSecret) {
    headers.authorization = `Basic ${Buffer.from(
      `${runtime.clientId}:${runtime.clientSecret}`,
    ).toString("base64")}`;
  }
  const token = await fetchJson(new URL(def.tokenEndpoint!), { method: "POST", headers, body });
  const accessToken = asString(token.access_token);
  if (!accessToken) throw new Error("X 没有返回 access_token");
  const userUrl = new URL(def.userInfoEndpoint!);
  userUrl.searchParams.set("user.fields", "profile_image_url,name,username");
  const response = await fetchJson(userUrl, {
    headers: { authorization: `Bearer ${accessToken}` },
  });
  const data = (response.data ?? response) as Record<string, unknown>;
  const subject = String(data.id ?? "");
  if (!subject) throw new Error("X 用户信息缺少 id");
  return {
    provider: "x",
    subject,
    email: null,
    emailVerified: false,
    name: asString(data.name) || asString(data.username) || "X 用户",
    username: asString(data.username) || null,
    avatarUrl: asString(data.profile_image_url),
  };
}

async function exchangeMicrosoft(
  runtime: ProviderRuntimeConfig,
  state: OAuthStateData,
  code: string,
): Promise<OAuthProfile> {
  const endpoints = microsoftEndpoints(runtime.extra);
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: state.redirectUri,
    code_verifier: state.codeVerifier,
    client_id: runtime.clientId,
    client_secret: runtime.clientSecret,
  });
  const token = await fetchJson(endpoints.token, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
  });
  const accessToken = asString(token.access_token);
  if (!accessToken) throw new Error("Microsoft 没有返回 access_token");
  const info = await fetchJson(new URL("https://graph.microsoft.com/oidc/userinfo"), {
    headers: { authorization: `Bearer ${accessToken}` },
  });
  const subject = asString(info.sub) || asString(info.oid);
  if (!subject) throw new Error("Microsoft 用户信息缺少 sub");
  const email = asString(info.email) || asString(info.preferred_username) || null;
  return {
    provider: "microsoft",
    subject,
    email,
    // Microsoft consumer email claims are not strong enough for automatic
    // cross-provider account linking; the user can link manually.
    emailVerified: false,
    name: asString(info.name) || asString(info.preferred_username) || "Microsoft 用户",
    username: asString(info.preferred_username) || null,
    avatarUrl: asString(info.picture),
  };
}

async function exchangeOidc(
  runtime: ProviderRuntimeConfig,
  state: OAuthStateData,
  currentUrl: URL,
): Promise<OAuthProfile> {
  const def = PROVIDER_DEFINITIONS[runtime.provider];
  const server = await discover(runtime);
  const client = clientFor(runtime);
  const clientAuth = await clientAuthFor(runtime);
  const params = oauth.validateAuthResponse(server, client, currentUrl);
  const response = await oauth.authorizationCodeGrantRequest(
    server,
    client,
    clientAuth,
    params,
    state.redirectUri,
    state.codeVerifier,
  );
  const result = await oauth.processAuthorizationCodeResponse(server, client, response, {
    expectedNonce: state.nonce,
    requireIdToken: true,
  });
  const claims = (oauth.getValidatedIdTokenClaims(result) ?? {}) as Record<string, unknown>;
  const subject = asString(claims.sub);
  if (!subject) throw new Error(`${def.label} 没有返回 subject`);

  let userInfo: Record<string, unknown> | undefined;
  if (server.userinfo_endpoint && result.access_token) {
    try {
      const infoResponse = await oauth.userInfoRequest(server, client, result.access_token);
      userInfo = (await oauth.processUserInfoResponse(
        server,
        client,
        subject,
        infoResponse,
      )) as unknown as Record<string, unknown>;
    } catch {
      /* optional: ID token claims are enough */
    }
  }
  return profileFromClaims(runtime.provider, subject, claims, userInfo);
}

export async function exchangeCodeForProfile(
  runtime: ProviderRuntimeConfig,
  state: OAuthStateData,
  args: { code: string; callbackUrl: URL },
): Promise<OAuthProfile> {
  if (runtime.provider === "github") {
    return exchangeGithub(runtime, state, args.code);
  }
  if (runtime.provider === "x") {
    return exchangeX(runtime, state, args.code);
  }
  if (runtime.provider === "microsoft") {
    return exchangeMicrosoft(runtime, state, args.code);
  }
  return exchangeOidc(runtime, state, args.callbackUrl);
}
