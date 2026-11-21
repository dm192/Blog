import { createHash, randomBytes } from "node:crypto";

export const SESSION_COOKIE = "malsa_session";
export const VISITOR_COOKIE = "malsa_vid";

const SCRYPT_KEY_LENGTH = 64;

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function createSessionToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: sha256(token) };
}

export function hashSessionToken(token: string): string {
  return sha256(token);
}

export function createVisitorId(): string {
  return randomBytes(16).toString("hex");
}

export function isVisitorId(value: string | undefined): value is string {
  return typeof value === "string" && /^[a-f0-9]{32}$/.test(value);
}

/** Visitors only ever appear in the database as this salted digest. */
export function hashVisitorId(visitorId: string): string {
  return sha256(`malsa-visitor:${visitorId}`);
}

export function hashIp(ip: string): string {
  return sha256(`malsa-ip:${ip}`).slice(0, 32);
}
