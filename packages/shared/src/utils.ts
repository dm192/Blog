import { COVER_TONES, type CoverTone, type PaginationMeta } from "./types.js";

const CJK_PATTERN =
  /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uac00-\ud7af]/gu;

const LATIN_WORD_PATTERN = /[A-Za-z0-9][A-Za-z0-9_+#'-]*/g;

/** Remove the parts of Markdown that should not count towards reading time. */
export function stripMarkdown(input: string): string {
  return input
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/~~~[\s\S]*?~~~/g, " ")
    .replace(/`[^`]*`/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/^#{1,6}\s+/gm, " ")
    .replace(/^>\s?/gm, " ")
    .replace(/[*_~|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Count words the way a mixed Chinese/English blog should:
 * one CJK character is one word, a run of Latin letters/digits is one word.
 */
export function countWords(markdown: string): number {
  const text = stripMarkdown(markdown);
  const cjk = text.match(CJK_PATTERN)?.length ?? 0;
  const latin = text.replace(CJK_PATTERN, " ").match(LATIN_WORD_PATTERN)?.length ?? 0;
  return cjk + latin;
}

const WORDS_PER_MINUTE = 320;

export function readingMinutesFromWords(words: number): number {
  return Math.max(1, Math.ceil(words / WORDS_PER_MINUTE));
}

export function readingMinutes(markdown: string): number {
  return readingMinutesFromWords(countWords(markdown));
}

export function excerptFromMarkdown(markdown: string, maxLength = 140): string {
  const text = stripMarkdown(markdown);
  if (text.length <= maxLength) return text;
  return `${text.slice(0, Math.max(1, maxLength - 1)).trimEnd()}…`;
}

/**
 * URL-safe slug that also keeps CJK characters (so Chinese titles still get a
 * readable, stable URL). Falls back to `post` when nothing survives.
 */
export function slugify(input: string): string {
  const normalized = input.normalize("NFKC").trim().toLowerCase();
  const words: string[] = [];
  let current = "";
  for (const char of normalized) {
    if (/[\p{L}\p{N}]/u.test(char)) {
      current += char;
    } else if (current) {
      words.push(current);
      current = "";
    }
  }
  if (current) words.push(current);
  const slug = words.join("-").slice(0, 96).replace(/^-+|-+$/g, "");
  return slug || "post";
}

/** Add `-2`, `-3`, … until the slug is free. */
export function uniqueSlug(desired: string, exists: (slug: string) => boolean): string {
  const base = slugify(desired);
  if (!exists(base)) return base;
  for (let index = 2; index < 1000; index += 1) {
    const candidate = `${base}-${index}`;
    if (!exists(candidate)) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
}

const TONE_FALLBACK: CoverTone = "aurora";

/** Deterministic cover gradient for posts without an uploaded image. */
export function pickCoverTone(seed: string): CoverTone {
  let hash = 0;
  for (const char of seed) {
    hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0;
  }
  return COVER_TONES[hash % COVER_TONES.length] ?? TONE_FALLBACK;
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** Escape `%`, `_` and `\` for a SQL LIKE … ESCAPE '\' pattern. */
export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (match) => `\\${match}`);
}

export function paginationMeta(page: number, pageSize: number, total: number): PaginationMeta {
  return {
    page,
    pageSize,
    total,
    totalPages: total === 0 ? 0 : Math.ceil(total / pageSize),
  };
}

export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

/** Coerce a query-string value to a bounded integer. */
export function toPositiveInt(value: unknown, fallback: number, min = 1, max = 1000): number {
  const parsed =
    typeof value === "number" ? value : Number.parseInt(typeof value === "string" ? value : "", 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(parsed)));
}
