import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { AccountProfile, AccountRole, OAuthProfile } from "@malsa/shared";
import type {
  FastifyInstance,
  InjectOptions,
  LightMyRequestResponse,
} from "fastify";
import { createApp, type BuiltApp } from "../src/app.js";
import type { Config } from "../src/config.js";
import { createSessionToken } from "../src/auth.js";

export interface TestContext extends BuiltApp {
  dir: string;
  close(): Promise<void>;
}

interface SetCookieCarrier {
  headers: Record<string, unknown>;
}

export const TEST_AUTH_SECRET = "test-secret";

/** Extract every `Set-Cookie` value from an inject response. */
export function setCookieValues(response: SetCookieCarrier): string[] {
  const header = response.headers["set-cookie"];
  if (Array.isArray(header)) return header.map(String);
  if (header === undefined || header === null) return [];
  return [String(header)];
}

/** Return the `name=value` pair for a cookie set by an inject response. */
export function cookieHeader(
  response: SetCookieCarrier,
  name: string,
): string | undefined {
  for (const value of setCookieValues(response)) {
    if (value.startsWith(`${name}=`)) return value.split(";")[0];
  }
  return undefined;
}

/** Return just the value of a cookie set by an inject response. */
export function cookieValue(
  response: SetCookieCarrier,
  name: string,
): string | undefined {
  const header = cookieHeader(response, name);
  return header ? header.slice(name.length + 1) : undefined;
}

/**
 * Boot the API against throwaway directories. Tests get the demo seed (7 posts,
 * comments, guestbook) but no administrator: auth starts uninitialized and is
 * driven through `devLogin` unless a test explicitly exercises setup.
 */
export async function createTestApp(
  overrides: Partial<Config> = {},
): Promise<TestContext> {
  const dir = mkdtempSync(path.join(tmpdir(), "malsa-api-test-"));
  const built = await createApp({
    logger: false,
    config: {
      rootDir: dir,
      dbPath: path.join(dir, "test.db"),
      uploadDir: path.join(dir, "uploads"),
      sessionTtlDays: 7,
      authSecret: TEST_AUTH_SECRET,
      setupToken: "",
      allowDevLogin: true,
      webOrigin: "",
      siteUrl: "",
      publicOrigin: "",
      seedMode: "demo",
      seedOnEmpty: true,
      serveWeb: false,
      production: false,
      rateLimitEnabled: false,
      ...overrides,
    },
  });

  return {
    ...built,
    dir,
    async close() {
      await built.app.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

export interface DevLoginResult {
  response: LightMyRequestResponse;
  cookie: string;
  user: AccountProfile;
}

/**
 * Log in through the local-only `/api/auth/dev-login` endpoint. Admin dev login
 * also marks auth as initialized, so this is the normal shortcut for tests.
 */
export async function devLogin(
  app: FastifyInstance,
  role: AccountRole = "admin",
): Promise<DevLoginResult> {
  const response = await app.inject({
    method: "POST",
    url: "/api/auth/dev-login",
    payload: { role },
  });
  if (response.statusCode !== 200) {
    throw new Error(`dev login failed: ${response.statusCode} ${response.body}`);
  }
  const user = response.json<{ data: { user: AccountProfile } }>().data.user;
  const cookie = cookieHeader(response, "malsa_session");
  if (!cookie) throw new Error("dev login did not set a session cookie");
  return { response, cookie, user };
}

/** Create a database-backed session for an existing account. */
export function sessionCookieFor(ctx: TestContext, accountId: number): string {
  const { token, tokenHash } = createSessionToken();
  ctx.store.createSession(
    tokenHash,
    accountId,
    new Date(Date.now() + 60 * 60 * 1000).toISOString(),
  );
  return `malsa_session=${token}`;
}

/** Create an extra account (and optionally link a provider) then sign it in. */
export function createAccountSession(
  ctx: TestContext,
  args: { displayName: string; role: AccountRole; profile?: OAuthProfile },
): { account: AccountProfile; cookie: string } {
  const accountId = ctx.store.createAccount({
    displayName: args.displayName,
    role: args.role,
  });
  if (!args.profile) return { account: ctx.store.getAccountById(accountId)!, cookie: sessionCookieFor(ctx, accountId) };
  ctx.store.linkOAuthAccount(accountId, args.profile);
  return {
    account: ctx.store.getAccountById(accountId)!,
    cookie: sessionCookieFor(ctx, accountId),
  };
}

/** Build a minimal OAuth profile fixture. */
export function oauthProfile(
  provider: OAuthProfile["provider"],
  subject: string,
  overrides: Partial<OAuthProfile> = {},
): OAuthProfile {
  return {
    provider,
    subject,
    email: `${provider}-${subject}@example.com`,
    emailVerified: true,
    name: `${provider} user ${subject}`,
    username: `${provider}-${subject}`,
    avatarUrl: "",
    ...overrides,
  };
}

export async function createPostAsAdmin(
  app: FastifyInstance,
  cookie: string,
  payload: Record<string, unknown> = {},
): Promise<LightMyRequestResponse> {
  return app.inject({
    method: "POST",
    url: "/api/admin/posts",
    headers: { cookie },
    payload: {
      title: "测试文章",
      content: "## 小节\n\n这是用于测试的正文内容。",
      ...payload,
    },
  });
}

/** Simulate a request coming from a public (non-loopback) address. */
export function remoteInject(
  app: FastifyInstance,
  options: InjectOptions,
): Promise<LightMyRequestResponse> {
  return app.inject({ remoteAddress: "8.8.8.8", ...options });
}

export interface MultipartBody {
  payload: Buffer;
  headers: Record<string, string>;
}

/** Build a single-file multipart/form-data body for image upload tests. */
export function multipartBody(args: {
  fieldName?: string;
  filename: string;
  contentType: string;
  content: Buffer;
}): MultipartBody {
  const boundary = "----malsa-test-boundary";
  const fieldName = args.fieldName ?? "file";
  const payload = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\n` +
        `Content-Disposition: form-data; name="${fieldName}"; filename="${args.filename}"\r\n` +
        `Content-Type: ${args.contentType}\r\n\r\n`,
      "utf8",
    ),
    args.content,
    Buffer.from(`\r\n--${boundary}--\r\n`, "utf8"),
  ]);
  return {
    payload,
    headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
  };
}

/** A tiny but signature-valid PNG header, enough for upload validation. */
export const PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
