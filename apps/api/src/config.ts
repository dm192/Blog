import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";

export type SeedMode = "none" | "minimal" | "demo";

export interface Config {
  rootDir: string;
  host: string;
  port: number;
  dbPath: string;
  uploadDir: string;
  sessionTtlDays: number;
  publicOrigin: string;
  authSecret: string;
  setupToken: string;
  allowDevLogin: boolean;
  webOrigin: string;
  siteUrl: string;
  seedMode: SeedMode;
  seedOnEmpty: boolean;
  serveWeb: boolean;
  webDist: string;
  production: boolean;
  rateLimitEnabled: boolean;
  logLevel: string;
}

const REPO_ROOT = path.resolve(import.meta.dirname, "../../..");

let envLoaded = false;

/**
 * Minimal .env loader that never overrides variables already present in the
 * environment (so tests and deployment config keep priority over local files).
 */
export function loadEnvFile(rootDir: string): void {
  if (envLoaded) return;
  envLoaded = true;
  const file = path.join(rootDir, ".env");
  if (!existsSync(file)) return;
  try {
    const content = readFileSync(file, "utf8");
    for (const line of content.split(/\r?\n/)) {
      const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
      if (!match) continue;
      const key = match[1]!;
      let value = match[2] ?? "";
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (process.env[key] === undefined) process.env[key] = value;
    }
  } catch (error) {
    console.warn(`[config] could not read ${file}:`, error instanceof Error ? error.message : error);
  }
}

function resolvePath(rootDir: string, value: string): string {
  return path.isAbsolute(value) ? value : path.resolve(rootDir, value);
}

function parseSeedMode(value: string | undefined, fallback: SeedMode): SeedMode {
  return value === "none" || value === "minimal" || value === "demo" ? value : fallback;
}

export function loadConfig(overrides: Partial<Config> = {}): Config {
  const rootDir = overrides.rootDir ?? REPO_ROOT;
  loadEnvFile(rootDir);
  const env = process.env;

  const port = Number.parseInt(env.PORT ?? "", 10);
  const sessionTtl = Number.parseInt(env.SESSION_TTL_DAYS ?? "", 10);

  return {
    rootDir,
    host: overrides.host ?? env.HOST ?? "127.0.0.1",
    port: overrides.port ?? (Number.isFinite(port) ? port : 8787),
    dbPath:
      overrides.dbPath ?? resolvePath(rootDir, env.DATABASE_PATH ?? "./data/blog.db"),
    uploadDir:
      overrides.uploadDir ?? resolvePath(rootDir, env.UPLOAD_DIR ?? "./data/uploads"),
    sessionTtlDays:
      overrides.sessionTtlDays ?? (Number.isFinite(sessionTtl) && sessionTtl > 0 ? sessionTtl : 7),
    publicOrigin:
      overrides.publicOrigin ?? env.PUBLIC_ORIGIN ?? env.SITE_URL ?? "",
    authSecret: overrides.authSecret ?? env.AUTH_SECRET ?? "",
    setupToken: overrides.setupToken ?? env.SETUP_TOKEN ?? "",
    allowDevLogin: overrides.allowDevLogin ?? env.ALLOW_DEV_LOGIN === "1",
    webOrigin: overrides.webOrigin ?? env.WEB_ORIGIN ?? "",
    siteUrl: overrides.siteUrl ?? env.SITE_URL ?? "",
    seedMode: overrides.seedMode ?? parseSeedMode(env.SEED_MODE?.toLowerCase(), "demo"),
    seedOnEmpty: overrides.seedOnEmpty ?? (env.SEED_ON_EMPTY ?? "1") !== "0",
    serveWeb: overrides.serveWeb ?? env.SERVE_WEB === "1",
    webDist: overrides.webDist ?? path.join(rootDir, "apps/web/dist"),
    production: overrides.production ?? env.NODE_ENV === "production",
    rateLimitEnabled: overrides.rateLimitEnabled ?? env.RATE_LIMIT !== "0",
    logLevel: overrides.logLevel ?? env.LOG_LEVEL ?? "info",
  };
}
