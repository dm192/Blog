import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Config } from "../config.js";

export const OAUTH_STATE_COOKIE = "malsa_oauth_state";
export const SETUP_COOKIE = "malsa_setup";
export const SETUP_COOKIE_TTL_SECONDS = 20 * 60;

const secretCache = new Map<string, Buffer>();

/** Resolve AUTH_SECRET or a generated `data/auth-secret` file, hashed to 32 bytes. */
export function getAuthKey(config: Config): Buffer {
  const cacheKey = config.dbPath;
  const cached = secretCache.get(cacheKey);
  if (cached) return cached;

  const configured = config.authSecret.trim();
  if (configured) {
    const key = createHash("sha256").update(configured).digest();
    secretCache.set(cacheKey, key);
    return key;
  }

  const dataDir = path.dirname(config.dbPath);
  mkdirSync(dataDir, { recursive: true });
  const file = path.join(dataDir, "auth-secret");
  let secret: string;
  if (existsSync(file)) {
    secret = readFileSync(file, "utf8").trim();
  } else {
    secret = randomBytes(32).toString("base64url");
    writeFileSync(file, `${secret}\n`, { mode: 0o600 });
    try {
      chmodSync(file, 0o600);
    } catch {
      /* best effort on non-POSIX filesystems */
    }
  }
  if (!secret) throw new Error("auth-secret is empty");
  const key = createHash("sha256").update(secret).digest();
  secretCache.set(cacheKey, key);
  return key;
}

export class SecretBox {
  constructor(private readonly key: Buffer, private readonly aad = "malsa") {}

  seal(value: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.key, iv);
    cipher.setAAD(Buffer.from(this.aad, "utf8"));
    const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
    const tag = cipher.getAuthTag();
    return [iv, tag, encrypted].map((part) => part.toString("base64url")).join(".");
  }

  open(payload: string | undefined | null): string | null {
    if (!payload) return null;
    const [ivPart, tagPart, dataPart] = payload.split(".");
    if (!ivPart || !tagPart || !dataPart) return null;
    try {
      const decipher = createDecipheriv(
        "aes-256-gcm",
        this.key,
        Buffer.from(ivPart, "base64url"),
      );
      decipher.setAAD(Buffer.from(this.aad, "utf8"));
      decipher.setAuthTag(Buffer.from(tagPart, "base64url"));
      return Buffer.concat([
        decipher.update(Buffer.from(dataPart, "base64url")),
        decipher.final(),
      ]).toString("utf8");
    } catch {
      return null;
    }
  }
}

export function providerSecretBox(config: Config, provider: string): SecretBox {
  return new SecretBox(getAuthKey(config), `provider:${provider}`);
}

export function stateBox(config: Config): SecretBox {
  return new SecretBox(getAuthKey(config), "oauth-state");
}

export function setupBox(config: Config): SecretBox {
  return new SecretBox(getAuthKey(config), "setup-session");
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export function isLoopbackIp(ip: string | undefined): boolean {
  if (!ip) return false;
  const normalized = ip.replace(/^::ffff:/, "");
  return normalized === "127.0.0.1" || normalized === "::1" || normalized === "localhost";
}

export function setupTokenPath(config: Config): string {
  return path.join(path.dirname(config.dbPath), "setup-token");
}

/** The token is generated once per uninitialized installation and persisted for the operator. */
export function getSetupToken(config: Config): string | null {
  if (config.setupToken) return config.setupToken;
  const file = setupTokenPath(config);
  if (existsSync(file)) {
    const value = readFileSync(file, "utf8").trim();
    if (value) return value;
  }
  const token = randomToken(24);
  try {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, `${token}\n`, { mode: 0o600 });
  } catch {
    return null;
  }
  return token;
}

export function clearSetupToken(config: Config): void {
  if (config.setupToken) return;
  try {
    unlinkSync(setupTokenPath(config));
  } catch {
    /* already gone */
  }
}

export interface SetupSession {
  expiresAt: number;
}

export function readSetupSession(config: Config, cookieValue: string | undefined): boolean {
  const raw = setupBox(config).open(cookieValue);
  if (!raw) return false;
  try {
    const parsed = JSON.parse(raw) as SetupSession;
    return typeof parsed.expiresAt === "number" && parsed.expiresAt > Date.now();
  } catch {
    return false;
  }
}

export function createSetupSessionToken(config: Config): string {
  return setupBox(config).seal(
    JSON.stringify({ expiresAt: Date.now() + SETUP_COOKIE_TTL_SECONDS * 1000 }),
  );
}
