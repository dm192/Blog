/* ==========================================================================
   Guestbook reply share card — pure Canvas 2D renderer.

   Everything is drawn locally: gradients, paths, the brand glyph and a
   deterministic grain pass. No network requests, no external images and no
   external fonts — only the system CJK stack plus a monospace stack.

   The renderer draws at 1x on a logical 1080×1440 / 1200×630 canvas so the
   exported PNG is crisp and its text metrics stay predictable.
   ========================================================================== */

import { DEFAULT_SITE_SETTINGS } from "@malsa/shared";

export type ShareCardFormat = "portrait" | "landscape";

export interface ShareCardData {
  siteTitle: string;
  brandLatin: string;
  siteUrl: string;
  message: {
    content: string;
    authorName: string;
    isAdmin: boolean;
    createdAt: string;
  };
  reply?: {
    content: string;
    authorName: string;
    isAdmin: boolean;
    createdAt: string;
  } | null;
}

export interface ShareCardDimensions {
  width: number;
  height: number;
}

/** Logical (CSS-pixel / export) sizes. The canvas is rendered at 1x. */
export const SHARE_CARD_DIMENSIONS: Record<ShareCardFormat, ShareCardDimensions> = {
  portrait: { width: 1080, height: 1440 },
  landscape: { width: 1200, height: 630 },
};

// ── fonts & palette ────────────────────────────────────────────────────────

const BODY_FAMILY = '"Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif';
const MONO_FAMILY =
  '"SFMono-Regular", "Cascadia Code", "JetBrains Mono", Menlo, Consolas, monospace';

const bodyFont = (size: number, weight: number | string = 400) =>
  `${weight} ${size}px ${BODY_FAMILY}`;
const monoFont = (size: number, weight: number | string = 400) =>
  `${weight} ${size}px ${MONO_FAMILY}`;

const INK = "#f6eefb";
const INK_MUTED = "rgba(246, 238, 251, 0.72)";
const INK_SUBTLE = "rgba(246, 238, 251, 0.5)";
const INK_FAINT = "rgba(246, 238, 251, 0.3)";
const HUD_LINE = "rgba(246, 238, 251, 0.34)";
const HUD_LINE_SOFT = "rgba(246, 238, 251, 0.17)";

const ROSE_RGB = "243, 169, 230";
const ORCHID_RGB = "215, 155, 247";
const IRIS_RGB = "162, 156, 255";
const BADGE_INK = "#f3c4f2";

type Ctx = CanvasRenderingContext2D;

// ── pure text helpers (exported for unit tests) ────────────────────────────

/**
 * CJK ideographs, kana, hangul and CJK punctuation may break between any two
 * characters; Latin runs stay together as words where possible.
 */
const CJK_PATTERN =
  /[\u2e80-\u2eff\u3000-\u303f\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff00-\uffef\uac00-\ud7af]/u;

/** Punctuation that must not be left alone at the end of a line. */
const CJK_OPENING_PUNCTUATION = "（【《「『〈〔｛［“‘";
/** Punctuation that must not be placed at the start of a line. */
const CJK_CLOSING_PUNCTUATION = "，。、；：？！）】》」』〉〕｝］”’…—～·";

/**
 * Wrap `text` into lines no wider than `maxWidth`, as measured by `measure`.
 * CJK text breaks per character, Latin words break on spaces, explicit
 * newlines are preserved and long unbreakable tokens are hard-broken.
 */
export function wrapText(
  text: string,
  maxWidth: number,
  measure: (text: string) => number,
): string[] {
  const limit = Number.isFinite(maxWidth) && maxWidth > 0 ? maxWidth : 1;
  const paragraphs = String(text ?? "")
    .replace(/\r\n?/g, "\n")
    .split("\n");
  const lines: string[] = [];

  for (const paragraph of paragraphs) {
    const content = paragraph.trim();
    if (!content) {
      lines.push("");
      continue;
    }

    // Tokenise: every CJK character is its own break opportunity, runs of
    // Latin/digits stay whole, whitespace becomes an explicit space token.
    const tokens: string[] = [];
    let buffer = "";
    for (const character of content) {
      if (CJK_PATTERN.test(character)) {
        if (buffer) tokens.push(buffer);
        buffer = "";
        tokens.push(character);
      } else if (character === " " || character === "\t") {
        if (buffer) tokens.push(buffer);
        buffer = "";
        tokens.push(" ");
      } else {
        buffer += character;
      }
    }
    if (buffer) tokens.push(buffer);

    // Keep CJK opening punctuation with the glyph that follows it and closing
    // punctuation with the glyph before it, so no line begins with `，` etc.
    const mergedTokens: string[] = [];
    let pendingOpening = "";
    for (const token of tokens) {
      if (token === " ") {
        if (pendingOpening) {
          mergedTokens.push(pendingOpening);
          pendingOpening = "";
        }
        mergedTokens.push(token);
        continue;
      }
      if (CJK_OPENING_PUNCTUATION.includes(token)) {
        pendingOpening += token;
        continue;
      }
      const combined = pendingOpening + token;
      pendingOpening = "";
      if (
        CJK_CLOSING_PUNCTUATION.includes(token) &&
        mergedTokens.length > 0 &&
        mergedTokens[mergedTokens.length - 1] !== " "
      ) {
        mergedTokens[mergedTokens.length - 1] += combined;
        continue;
      }
      mergedTokens.push(combined);
    }
    if (pendingOpening) mergedTokens.push(pendingOpening);

    let line = "";
    for (const token of mergedTokens) {
      if (token === " ") {
        if (line) line += " ";
        continue;
      }
      const candidate = line + token;
      if (!line || measure(candidate) <= limit) {
        if (!line && measure(token) > limit) {
          // A single word wider than the line: hard-break it per character.
          for (const character of token) {
            if (line && measure(line + character) > limit) {
              lines.push(line.trimEnd());
              line = character;
            } else {
              line += character;
            }
          }
        } else {
          line = candidate;
        }
      } else {
        lines.push(line.trimEnd());
        line = token;
        if (measure(line) > limit) {
          let broken = "";
          for (const character of line) {
            if (broken && measure(broken + character) > limit) {
              lines.push(broken);
              broken = character;
            } else {
              broken += character;
            }
          }
          line = broken;
        }
      }
    }
    if (line.trim()) lines.push(line.trimEnd());
  }

  return lines;
}

/** `wrapText` bound to a real canvas context's text metrics. */
export function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  return wrapText(text, maxWidth, (value) => ctx.measureText(value).width);
}

/**
 * Keep at most `maxLines` wrapped lines; when truncating, the final kept line
 * gets an ellipsis so the block never ends mid-sentence without a signal.
 */
export function fitTextLines(lines: readonly string[], maxLines: number): string[] {
  const limit = Math.max(1, Math.floor(maxLines));
  if (lines.length <= limit) return [...lines];
  const kept = lines.slice(0, limit);
  const last = kept[limit - 1] ?? "";
  kept[limit - 1] = `${last.trimEnd()}…`;
  return kept;
}

/** Format an ISO timestamp as `YYYY.MM.DD` in the visitor's local time. */
export function formatShareDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${year}.${month}.${day}`;
}

// ── measurement / truncation helpers ───────────────────────────────────────

function truncateToWidth(ctx: Ctx, text: string, maxWidth: number): string {
  if (maxWidth <= 0) return "…";
  if (ctx.measureText(text).width <= maxWidth) return text;
  let content = text;
  while (content.length > 0 && ctx.measureText(`${content}…`).width > maxWidth) {
    content = content.slice(0, -1);
  }
  return `${content}…`;
}

function measureSpaced(ctx: Ctx, text: string, spacing: number): number {
  const characters = Array.from(text);
  let width = 0;
  for (const character of characters) width += ctx.measureText(character).width;
  return width + Math.max(0, characters.length - 1) * spacing;
}

function truncateSpacedToWidth(
  ctx: Ctx,
  text: string,
  maxWidth: number,
  spacing: number,
): string {
  if (measureSpaced(ctx, text, spacing) <= maxWidth) return text;
  const characters = Array.from(text);
  while (characters.length > 0) {
    const candidate = `${characters.join("")}…`;
    if (measureSpaced(ctx, candidate, spacing) <= maxWidth) return candidate;
    characters.pop();
  }
  return "…";
}

interface SpacedTextOptions {
  font: string;
  color: string;
  spacing: number;
  align?: "left" | "right" | "center";
  maxWidth?: number;
}

/** Draw mono-style letter-spaced text. Canvas lacks reliable letterSpacing. */
function drawSpacedText(
  ctx: Ctx,
  text: string,
  x: number,
  baseline: number,
  options: SpacedTextOptions,
): number {
  ctx.save();
  ctx.font = options.font;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  let content = text;
  if (options.maxWidth !== undefined) {
    content = truncateSpacedToWidth(ctx, content, options.maxWidth, options.spacing);
  }
  const width = measureSpaced(ctx, content, options.spacing);
  const align = options.align ?? "left";
  let cursor = align === "right" ? x - width : align === "center" ? x - width / 2 : x;
  ctx.fillStyle = options.color;
  for (const character of Array.from(content)) {
    ctx.fillText(character, cursor, baseline);
    cursor += ctx.measureText(character).width + options.spacing;
  }
  ctx.restore();
  return width;
}

interface BodyTextOptions {
  size: number;
  weight?: number | string;
  color: string;
  maxWidth?: number;
  align?: CanvasTextAlign;
}

function drawBodyText(
  ctx: Ctx,
  text: string,
  x: number,
  baseline: number,
  options: BodyTextOptions,
): number {
  ctx.save();
  ctx.font = bodyFont(options.size, options.weight ?? 400);
  ctx.fillStyle = options.color;
  ctx.textAlign = options.align ?? "left";
  ctx.textBaseline = "alphabetic";
  const content =
    options.maxWidth === undefined ? text : truncateToWidth(ctx, text, options.maxWidth);
  ctx.fillText(content, x, baseline);
  const width = ctx.measureText(content).width;
  ctx.restore();
  return width;
}

function measureBodyText(
  ctx: Ctx,
  text: string,
  size: number,
  weight: number | string = 400,
): number {
  ctx.save();
  ctx.font = bodyFont(size, weight);
  const width = ctx.measureText(text).width;
  ctx.restore();
  return width;
}

// ── path / decorative helpers ──────────────────────────────────────────────

function roundedRectPath(ctx: Ctx, x: number, y: number, width: number, height: number, radius: number) {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function paintRadialGlow(ctx: Ctx, x: number, y: number, radius: number, rgb: string, strength: number) {
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, `rgba(${rgb}, ${strength})`);
  gradient.addColorStop(0.42, `rgba(${rgb}, ${strength * 0.42})`);
  gradient.addColorStop(0.72, `rgba(${rgb}, ${strength * 0.13})`);
  gradient.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
}

function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function paintGrid(ctx: Ctx, width: number, height: number, spacing: number) {
  ctx.save();
  ctx.lineWidth = 1;
  ctx.strokeStyle = "rgba(243, 169, 230, 0.05)";
  ctx.beginPath();
  for (let x = spacing; x < width; x += spacing) {
    const px = Math.round(x) + 0.5;
    ctx.moveTo(px, 0);
    ctx.lineTo(px, height);
  }
  for (let y = spacing; y < height; y += spacing) {
    const py = Math.round(y) + 0.5;
    ctx.moveTo(0, py);
    ctx.lineTo(width, py);
  }
  ctx.stroke();
  ctx.restore();
}

function paintScanlines(ctx: Ctx, width: number, height: number) {
  ctx.save();
  ctx.fillStyle = "rgba(246, 238, 251, 0.016)";
  for (let y = 0; y < height; y += 4) ctx.fillRect(0, y, width, 1);
  ctx.restore();
}

function paintGrain(ctx: Ctx, width: number, height: number) {
  const random = createSeededRandom(0x5eed_c0de);
  const dots = Math.round((width * height) / 1400);
  ctx.save();
  for (let index = 0; index < dots; index += 1) {
    const x = Math.floor(random() * width);
    const y = Math.floor(random() * height);
    const alpha = 0.014 + random() * 0.05;
    ctx.fillStyle = `rgba(246, 238, 251, ${alpha.toFixed(3)})`;
    const dot = random() > 0.86 ? 2 : 1;
    ctx.fillRect(x, y, dot, dot);
  }
  ctx.restore();
}

function paintBackground(ctx: Ctx, width: number, height: number) {
  const base = ctx.createLinearGradient(0, 0, width, height);
  base.addColorStop(0, "#191122");
  base.addColorStop(0.52, "#120c19");
  base.addColorStop(1, "#0b0711");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, width, height);

  const maxSide = Math.max(width, height);
  paintRadialGlow(ctx, width * 0.8, height * 0.13, maxSide * 0.62, ROSE_RGB, 0.32);
  paintRadialGlow(ctx, width * 0.1, height * 0.82, maxSide * 0.58, IRIS_RGB, 0.24);
  paintRadialGlow(ctx, width * 0.62, height * 0.52, maxSide * 0.3, ORCHID_RGB, 0.11);

  // Diagonal aurora sheen across the whole card.
  const sheen = ctx.createLinearGradient(0, 0, width, height);
  sheen.addColorStop(0, "rgba(243, 169, 230, 0)");
  sheen.addColorStop(0.42, "rgba(243, 169, 230, 0.065)");
  sheen.addColorStop(0.58, "rgba(162, 156, 255, 0.075)");
  sheen.addColorStop(1, "rgba(162, 156, 255, 0)");
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, width, height);

  paintGrid(ctx, width, height, width >= 1200 ? 64 : 72);
  paintScanlines(ctx, width, height);
  paintGrain(ctx, width, height);

  const vignette = ctx.createRadialGradient(
    width * 0.5,
    height * 0.44,
    Math.min(width, height) * 0.2,
    width * 0.5,
    height * 0.5,
    maxSide * 0.72,
  );
  vignette.addColorStop(0, "rgba(5, 2, 9, 0)");
  vignette.addColorStop(0.72, "rgba(5, 2, 9, 0.16)");
  vignette.addColorStop(1, "rgba(5, 2, 9, 0.56)");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);
}

function paintHorizontalRule(
  ctx: Ctx,
  x: number,
  y: number,
  width: number,
  rgb = ROSE_RGB,
  alpha = 0.4,
) {
  const gradient = ctx.createLinearGradient(x, y, x + width, y);
  gradient.addColorStop(0, `rgba(${rgb}, ${alpha})`);
  gradient.addColorStop(0.55, `rgba(${rgb}, ${alpha * 0.3})`);
  gradient.addColorStop(1, "rgba(246, 238, 251, 0)");
  ctx.save();
  ctx.fillStyle = gradient;
  ctx.fillRect(x, Math.round(y), width, 1);
  ctx.restore();
}

function paintAccentBar(ctx: Ctx, x: number, y: number, width: number, height: number) {
  const gradient = ctx.createLinearGradient(x, y, x, y + height);
  gradient.addColorStop(0, "rgba(243, 169, 230, 0.9)");
  gradient.addColorStop(0.55, "rgba(215, 155, 247, 0.75)");
  gradient.addColorStop(1, "rgba(162, 156, 255, 0.45)");
  roundedRectPath(ctx, x, y, width, height, width / 2);
  ctx.save();
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.restore();
}

/** HUD corner brackets — the same ivory line-work that frames the intro. */
function paintHudFrame(ctx: Ctx, width: number, height: number, inset: number, arm: number) {
  ctx.save();
  ctx.lineWidth = 1.5;
  ctx.lineCap = "square";
  const corners: Array<[number, number, 1 | -1, 1 | -1]> = [
    [inset, inset, 1, 1],
    [width - inset, inset, -1, 1],
    [inset, height - inset, 1, -1],
    [width - inset, height - inset, -1, -1],
  ];
  for (const [x, y, sx, sy] of corners) {
    ctx.strokeStyle = HUD_LINE;
    ctx.beginPath();
    ctx.moveTo(x, y + arm * sy);
    ctx.lineTo(x, y);
    ctx.lineTo(x + arm * sx, y);
    ctx.stroke();

    ctx.strokeStyle = HUD_LINE_SOFT;
    ctx.beginPath();
    ctx.moveTo(x + 9 * sx, y + 12 * sy);
    ctx.lineTo(x + 9 * sx, y + 26 * sy);
    ctx.stroke();
  }
  ctx.restore();
}

function paintSideLabel(ctx: Ctx, text: string, x: number, y: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.PI / 2);
  drawSpacedText(ctx, text, 0, 0, {
    font: monoFont(11, 400),
    color: INK_FAINT,
    spacing: 3.4,
    align: "center",
  });
  ctx.restore();
}

/** Simplified house-with-an-arch glyph redrawn from the site wordmark. */
function paintBrandGlyph(ctx: Ctx, x: number, y: number, size: number) {
  const scale = size / 64;
  const gradient = ctx.createLinearGradient(x, y, x + size, y + size);
  gradient.addColorStop(0, "#fbc0f2");
  gradient.addColorStop(0.48, "#d79bf7");
  gradient.addColorStop(1, "#96a6ff");

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.moveTo(16, 30.5);
  ctx.lineTo(32, 15);
  ctx.lineTo(48, 30.5);
  ctx.lineTo(48, 48);
  ctx.quadraticCurveTo(48, 50, 46, 50);
  ctx.lineTo(38, 50);
  ctx.lineTo(38, 38.5);
  ctx.quadraticCurveTo(38, 36.5, 36, 36.5);
  ctx.lineTo(28, 36.5);
  ctx.quadraticCurveTo(26, 36.5, 26, 38.5);
  ctx.lineTo(26, 50);
  ctx.lineTo(18, 50);
  ctx.quadraticCurveTo(16, 50, 16, 48);
  ctx.closePath();
  ctx.fillStyle = "rgba(243, 169, 230, 0.08)";
  ctx.fill();
  ctx.strokeStyle = gradient;
  ctx.lineWidth = 2.7;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.stroke();
  ctx.restore();
}

function paintMonogram(
  ctx: Ctx,
  centerX: number,
  centerY: number,
  radius: number,
  name: string,
  isAdmin: boolean,
) {
  ctx.save();
  const fill = ctx.createLinearGradient(
    centerX - radius,
    centerY - radius,
    centerX + radius,
    centerY + radius,
  );
  if (isAdmin) {
    fill.addColorStop(0, "rgba(243, 169, 230, 0.42)");
    fill.addColorStop(1, "rgba(215, 155, 247, 0.32)");
  } else {
    fill.addColorStop(0, "rgba(162, 156, 255, 0.3)");
    fill.addColorStop(1, "rgba(147, 210, 255, 0.22)");
  }
  ctx.beginPath();
  ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = "rgba(246, 238, 251, 0.3)";
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(centerX, centerY, radius - 3.5, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(246, 238, 251, 0.12)";
  ctx.stroke();

  ctx.font = bodyFont(Math.round(radius * 0.95), 600);
  ctx.fillStyle = INK;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(monogramInitial(name), centerX, centerY + radius * 0.04);
  ctx.restore();
}

function monogramInitial(name: string): string {
  const characters = Array.from((name || "").trim());
  const first = characters[0] ?? "?";
  return /[a-z]/i.test(first) ? first.toUpperCase() : first;
}

interface BadgeOptions {
  size?: number;
  height?: number;
  align?: "left" | "right";
}

/** Small glass pill, e.g. the `ADMIN · 管理员` mark in the reply header. */
function paintBadge(
  ctx: Ctx,
  label: string,
  x: number,
  centerY: number,
  options: BadgeOptions = {},
): number {
  const fontSize = options.size ?? 13;
  const height = options.height ?? 28;
  const spacing = fontSize * 0.11;
  const paddingX = Math.round(fontSize * 0.9);
  ctx.save();
  ctx.font = monoFont(fontSize, 600);
  const textWidth = measureSpaced(ctx, label, spacing);
  const width = textWidth + paddingX * 2;
  const left = options.align === "right" ? x - width : x;
  roundedRectPath(ctx, left, centerY - height / 2, width, height, height / 2);
  ctx.fillStyle = "rgba(243, 169, 230, 0.15)";
  ctx.fill();
  ctx.strokeStyle = "rgba(243, 169, 230, 0.45)";
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = BADGE_INK;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  let cursor = left + paddingX;
  for (const character of Array.from(label)) {
    ctx.fillText(character, cursor, centerY + 0.5);
    cursor += ctx.measureText(character).width + spacing;
  }
  ctx.restore();
  return width;
}

function measureBadgeWidth(ctx: Ctx, label: string, fontSize = 13): number {
  const spacing = fontSize * 0.11;
  const paddingX = Math.round(fontSize * 0.9);
  ctx.save();
  ctx.font = monoFont(fontSize, 600);
  const width = measureSpaced(ctx, label, spacing) + paddingX * 2;
  ctx.restore();
  return width;
}

/** Frosted reply panel: translucent fill, hairline border, top sheen, accent bar. */
function paintGlassPanel(
  ctx: Ctx,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
  padding: number,
) {
  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
  ctx.shadowBlur = 46;
  ctx.shadowOffsetY = 20;
  roundedRectPath(ctx, x, y, width, height, radius);
  ctx.fillStyle = "rgba(255, 255, 255, 0.05)";
  ctx.fill();
  ctx.restore();

  ctx.save();
  roundedRectPath(ctx, x, y, width, height, radius);
  ctx.strokeStyle = "rgba(243, 169, 230, 0.24)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Soft top-edge highlight.
  const highlight = ctx.createLinearGradient(x, y, x + width, y);
  highlight.addColorStop(0, "rgba(243, 169, 230, 0)");
  highlight.addColorStop(0.35, "rgba(246, 238, 251, 0.22)");
  highlight.addColorStop(0.65, "rgba(162, 156, 255, 0.16)");
  highlight.addColorStop(1, "rgba(246, 238, 251, 0)");
  ctx.beginPath();
  ctx.moveTo(x + radius, y + 1);
  ctx.lineTo(x + width - radius, y + 1);
  ctx.strokeStyle = highlight;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();

  paintAccentBar(ctx, x + Math.round(padding / 2) - 1.5, y + 38, 3, height - 76);
}

// ── adaptive text block fitting ────────────────────────────────────────────

interface FitTextOptions {
  maxWidth: number;
  maxHeight: number;
  maxLines: number;
  maxFontSize: number;
  minFontSize: number;
  lineHeightRatio: number;
  font: (size: number) => string;
}

interface FittedText {
  lines: string[];
  fontSize: number;
  lineHeight: number;
}

/**
 * Wrap and shrink a paragraph until it fits both the line budget and the
 * available height. Falls back to ellipsis truncation at `minFontSize`, so
 * text can never overflow the card.
 */
function fitCanvasText(ctx: Ctx, text: string, options: FitTextOptions): FittedText {
  const maxLines = Math.max(1, Math.floor(options.maxLines));
  const maxHeight = Math.max(1, options.maxHeight);
  const step = options.maxFontSize > 32 ? 2 : 1;

  for (let size = options.maxFontSize; size >= options.minFontSize; size -= step) {
    ctx.font = options.font(size);
    const wrapped = wrapCanvasText(ctx, text, options.maxWidth);
    const lineHeight = Math.max(1, Math.round(size * options.lineHeightRatio));
    if (wrapped.length <= maxLines && wrapped.length * lineHeight <= maxHeight) {
      return { lines: wrapped, fontSize: size, lineHeight };
    }
  }

  // Still too long at the minimum size — trim with an ellipsis.
  const size = options.minFontSize;
  ctx.font = options.font(size);
  const lineHeight = Math.max(1, Math.round(size * options.lineHeightRatio));
  const allowedLines = Math.max(1, Math.min(maxLines, Math.floor(maxHeight / lineHeight)));
  const wrapped = wrapCanvasText(ctx, text, options.maxWidth);
  const lines = fitTextLines(wrapped, allowedLines);
  const lastIndex = lines.length - 1;
  if (lastIndex >= 0) {
    lines[lastIndex] = truncateToWidth(ctx, lines[lastIndex] ?? "", options.maxWidth);
  }
  return { lines, fontSize: size, lineHeight };
}

function drawFittedText(
  ctx: Ctx,
  text: string,
  x: number,
  firstBaseline: number,
  color: string,
  options: FitTextOptions,
): FittedText & { bottom: number } {
  const shouldDraw = text.trim().length > 0;
  const fitted = fitCanvasText(ctx, shouldDraw ? text : "—", options);
  ctx.save();
  ctx.font = options.font(fitted.fontSize);
  ctx.fillStyle = color;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  let baseline = firstBaseline;
  for (const line of fitted.lines) {
    if (line) ctx.fillText(line, x, baseline);
    baseline += fitted.lineHeight;
  }
  ctx.restore();
  return { ...fitted, bottom: baseline };
}

// ── shared data normalisation ──────────────────────────────────────────────

interface ResolvedMessage {
  content: string;
  authorName: string;
  isAdmin: boolean;
  createdAt: string;
}

interface ResolvedData {
  siteTitle: string;
  brandLatin: string;
  siteUrl: string;
  message: ResolvedMessage;
  reply: ResolvedMessage | null;
}

function safeString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function resolveMessage(
  value:
    | { content?: unknown; authorName?: unknown; isAdmin?: unknown; createdAt?: unknown }
    | null
    | undefined,
): ResolvedMessage {
  return {
    content: safeString(value?.content).replace(/\r\n?/g, "\n").trim(),
    authorName: safeString(value?.authorName).trim() || "匿名访客",
    isAdmin: Boolean(value?.isAdmin),
    createdAt: safeString(value?.createdAt),
  };
}

function resolveData(data: ShareCardData): ResolvedData {
  const message = resolveMessage(data?.message);
  return {
    siteTitle:
      safeString(data?.siteTitle).trim() || DEFAULT_SITE_SETTINGS.siteTitle,
    brandLatin: safeString(data?.brandLatin).trim() || "MALSA",
    siteUrl: safeString(data?.siteUrl).trim(),
    message,
    reply: data?.reply ? resolveMessage(data.reply) : null,
  };
}

function displaySiteUrl(url: string, fallback: string): string {
  const cleaned = url.replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  return cleaned || fallback;
}

// ── portrait card: 1080 × 1440 ─────────────────────────────────────────────

function paintPortraitCard(ctx: Ctx, data: ResolvedData, width: number, height: number) {
  const margin = 84;
  const contentRight = width - margin;
  const contentWidth = contentRight - margin;
  const wordmarkX = margin + 84;

  // Header ────────────────────────────────────────────────────────────────
  paintBrandGlyph(ctx, margin, 88, 64);
  drawSpacedText(ctx, data.brandLatin.toUpperCase(), wordmarkX, 126, {
    font: bodyFont(34, 700),
    color: INK,
    spacing: 7,
    maxWidth: 420,
  });
  drawBodyText(ctx, data.siteTitle, wordmarkX, 160, {
    size: 20,
    color: INK_SUBTLE,
    maxWidth: 520,
  });
  drawSpacedText(ctx, "GUESTBOOK // TRANSMISSION", contentRight, 114, {
    font: monoFont(16, 500),
    color: INK_SUBTLE,
    spacing: 2.4,
    align: "right",
    maxWidth: 520,
  });
  drawSpacedText(ctx, "REPLY CARD // 001", contentRight, 142, {
    font: monoFont(13, 400),
    color: INK_FAINT,
    spacing: 2.6,
    align: "right",
    maxWidth: 400,
  });
  paintHorizontalRule(ctx, margin, 198, contentWidth);
  paintSideLabel(ctx, "TRANS // 001", width - 30, height * 0.5);

  // Message ───────────────────────────────────────────────────────────────
  drawSpacedText(ctx, "MESSAGE // 留言", margin, 256, {
    font: monoFont(16, 500),
    color: INK_SUBTLE,
    spacing: 2.4,
    maxWidth: 320,
  });
  drawSpacedText(ctx, "SIGNAL / 001", contentRight, 256, {
    font: monoFont(13, 400),
    color: INK_FAINT,
    spacing: 2.2,
    align: "right",
  });

  const messageTop = 298;
  const messageOptions: FitTextOptions = {
    maxWidth: contentWidth - 40,
    maxHeight: 320,
    maxLines: 5,
    maxFontSize: 46,
    minFontSize: 27,
    lineHeightRatio: 1.42,
    font: (size) => bodyFont(size, 400),
  };
  const messageText = data.message.content || "（这条留言还没有内容）";
  const messageBlock = fitCanvasText(ctx, messageText, messageOptions);
  paintAccentBar(
    ctx,
    margin,
    messageTop + 2,
    3,
    Math.max(52, Math.min(336, messageBlock.lines.length * messageBlock.lineHeight - 6)),
  );
  drawFittedText(
    ctx,
    messageText,
    margin + 40,
    messageTop + Math.round(messageBlock.fontSize * 1.06),
    INK,
    messageOptions,
  );

  // Author row ─────────────────────────────────────────────────────────────
  paintHorizontalRule(ctx, margin, 664, contentWidth, ROSE_RGB, 0.26);
  const authorBaseline = 716;
  const authorCenterY = authorBaseline - 10;
  paintMonogram(ctx, margin + 28, authorCenterY, 28, data.message.authorName, data.message.isAdmin);
  const authorDate = formatShareDate(data.message.createdAt);
  if (authorDate) {
    drawSpacedText(ctx, authorDate, contentRight, authorBaseline - 2, {
      font: monoFont(17, 400),
      color: INK_SUBTLE,
      spacing: 1.4,
      align: "right",
      maxWidth: 240,
    });
  }
  const messageBadgeWidth = data.message.isAdmin ? measureBadgeWidth(ctx, "ADMIN") + 16 : 0;
  const nameX = margin + 76;
  const nameMaxWidth = contentRight - nameX - 300 - messageBadgeWidth;
  const nameWidth = drawBodyText(ctx, data.message.authorName, nameX, authorBaseline, {
    size: 30,
    weight: 600,
    color: INK,
    maxWidth: Math.max(120, nameMaxWidth),
  });
  if (data.message.isAdmin) {
    paintBadge(ctx, "ADMIN", nameX + nameWidth + 16, authorCenterY);
  }

  // Reply panel ────────────────────────────────────────────────────────────
  const panelX = margin;
  const panelY = 792;
  const panelWidth = contentWidth;
  const panelHeight = 466;
  const padding = 36;
  paintGlassPanel(ctx, panelX, panelY, panelWidth, panelHeight, 28, padding);

  const reply = data.reply;
  const panelInnerX = panelX + padding;
  const panelInnerRight = panelX + panelWidth - padding;
  const panelInnerWidth = panelInnerRight - panelInnerX;
  const replyBaseline = panelY + 128;

  drawSpacedText(ctx, "REPLY // 回复", panelInnerX, panelY + 54, {
    font: monoFont(16, 500),
    color: INK_SUBTLE,
    spacing: 2.4,
    maxWidth: 260,
  });

  if (reply?.isAdmin) {
    paintBadge(ctx, "ADMIN · 管理员", panelInnerRight, panelY + 46, { align: "right" });
  } else if (!reply) {
    drawSpacedText(ctx, "AWAITING REPLY", panelInnerRight, panelY + 54, {
      font: monoFont(12, 400),
      color: INK_FAINT,
      spacing: 2.4,
      align: "right",
    });
  }

  const replyOptions: FitTextOptions = {
    maxWidth: panelInnerWidth,
    maxHeight: 236,
    maxLines: 4,
    maxFontSize: 33,
    minFontSize: 21,
    lineHeightRatio: 1.5,
    font: (size) => bodyFont(size, 400),
  };
  const replyText = reply?.content || "还没有收到回复，等管理员回复后这张卡片会更完整。";
  drawFittedText(
    ctx,
    replyText,
    panelInnerX,
    replyBaseline,
    reply ? INK_MUTED : INK_FAINT,
    replyOptions,
  );

  paintHorizontalRule(ctx, panelInnerX, panelY + 356, panelInnerWidth, ROSE_RGB, 0.22);

  if (reply) {
    const replyAuthorBaseline = panelY + 414;
    const replyAuthorCenter = replyAuthorBaseline - 8;
    paintMonogram(
      ctx,
      panelInnerX + 20,
      replyAuthorCenter,
      20,
      reply.authorName,
      reply.isAdmin,
    );
    const replyDate = formatShareDate(reply.createdAt);
    if (replyDate) {
      drawSpacedText(ctx, replyDate, panelInnerRight, replyAuthorBaseline - 2, {
        font: monoFont(15, 400),
        color: INK_SUBTLE,
        spacing: 1.2,
        align: "right",
        maxWidth: 220,
      });
    }
    drawBodyText(ctx, reply.authorName, panelInnerX + 56, replyAuthorBaseline, {
      size: 23,
      weight: 600,
      color: INK,
      maxWidth: panelInnerWidth - 220,
    });
  } else {
    drawSpacedText(ctx, "AWAITING REPLY // 等待回复", panelInnerX, panelY + 414, {
      font: monoFont(13, 400),
      color: INK_FAINT,
      spacing: 2,
      maxWidth: panelInnerWidth,
    });
  }

  // Footer ─────────────────────────────────────────────────────────────────
  paintHorizontalRule(ctx, margin, 1306, contentWidth, ROSE_RGB, 0.32);
  const footerBaseline = 1354;
  drawSpacedText(
    ctx,
    displaySiteUrl(data.siteUrl, data.brandLatin.toLowerCase()),
    margin,
    footerBaseline,
    {
      font: monoFont(17, 400),
      color: INK_MUTED,
      spacing: 1.6,
      maxWidth: 680,
    },
  );
  drawSpacedText(ctx, "REPLY CARD", contentRight, footerBaseline, {
    font: monoFont(13, 400),
    color: INK_FAINT,
    spacing: 2.8,
    align: "right",
  });

  paintHudFrame(ctx, width, height, 44, 56);
}

// ── landscape card: 1200 × 630 ─────────────────────────────────────────────

function paintLandscapeCard(ctx: Ctx, data: ResolvedData, width: number, height: number) {
  const margin = 64;
  const contentRight = width - margin;
  const columnRight = 604;
  const wordmarkX = margin + 60;

  // Header ────────────────────────────────────────────────────────────────
  paintBrandGlyph(ctx, margin, 50, 46);
  drawSpacedText(ctx, data.brandLatin.toUpperCase(), wordmarkX, 82, {
    font: bodyFont(25, 700),
    color: INK,
    spacing: 5.5,
    maxWidth: 360,
  });
  drawBodyText(ctx, data.siteTitle, wordmarkX, 106, {
    size: 15,
    color: INK_SUBTLE,
    maxWidth: 380,
  });
  drawSpacedText(ctx, "GUESTBOOK // TRANSMISSION", contentRight, 78, {
    font: monoFont(15, 500),
    color: INK_SUBTLE,
    spacing: 2.2,
    align: "right",
    maxWidth: 520,
  });
  drawSpacedText(ctx, "REPLY CARD // 001", contentRight, 100, {
    font: monoFont(12, 400),
    color: INK_FAINT,
    spacing: 2.4,
    align: "right",
    maxWidth: 400,
  });
  paintHorizontalRule(ctx, margin, 130, contentRight - margin);

  // Message column ────────────────────────────────────────────────────────
  drawSpacedText(ctx, "MESSAGE // 留言", margin, 174, {
    font: monoFont(14, 500),
    color: INK_SUBTLE,
    spacing: 2.2,
    maxWidth: 260,
  });
  drawSpacedText(ctx, "SIGNAL / 001", columnRight, 174, {
    font: monoFont(12, 400),
    color: INK_FAINT,
    spacing: 2,
    align: "right",
  });

  const messageTop = 206;
  const messageOptions: FitTextOptions = {
    maxWidth: columnRight - (margin + 32),
    maxHeight: 260,
    maxLines: 5,
    maxFontSize: 34,
    minFontSize: 19,
    lineHeightRatio: 1.42,
    font: (size) => bodyFont(size, 400),
  };
  const messageText = data.message.content || "（这条留言还没有内容）";
  const messageBlock = fitCanvasText(ctx, messageText, messageOptions);
  paintAccentBar(
    ctx,
    margin,
    messageTop + 2,
    3,
    Math.max(44, Math.min(252, messageBlock.lines.length * messageBlock.lineHeight - 4)),
  );
  drawFittedText(
    ctx,
    messageText,
    margin + 32,
    messageTop + Math.round(messageBlock.fontSize * 1.06),
    INK,
    messageOptions,
  );

  // Message author ─────────────────────────────────────────────────────────
  const authorBaseline = 510;
  const authorCenter = authorBaseline - 8;
  const authorDate = formatShareDate(data.message.createdAt);
  if (authorDate) {
    drawSpacedText(ctx, authorDate, columnRight, authorBaseline - 2, {
      font: monoFont(14, 400),
      color: INK_SUBTLE,
      spacing: 1.2,
      align: "right",
      maxWidth: 200,
    });
  }
  const messageBadgeWidth = data.message.isAdmin ? measureBadgeWidth(ctx, "ADMIN", 12) + 14 : 0;
  paintMonogram(ctx, margin + 22, authorCenter, 22, data.message.authorName, data.message.isAdmin);
  const nameX = margin + 58;
  const nameWidth = drawBodyText(ctx, data.message.authorName, nameX, authorBaseline, {
    size: 22,
    weight: 600,
    color: INK,
    maxWidth: Math.max(90, columnRight - nameX - 210 - messageBadgeWidth),
  });
  if (data.message.isAdmin) {
    paintBadge(ctx, "ADMIN", nameX + nameWidth + 14, authorCenter, { size: 12, height: 25 });
  }

  // Reply panel ────────────────────────────────────────────────────────────
  const panelX = 652;
  const panelY = 156;
  const panelWidth = contentRight - panelX;
  const panelHeight = height - panelY - 98;
  const padding = 30;
  paintGlassPanel(ctx, panelX, panelY, panelWidth, panelHeight, 24, padding);

  const reply = data.reply;
  const panelInnerX = panelX + padding;
  const panelInnerRight = panelX + panelWidth - padding;
  const panelInnerWidth = panelInnerRight - panelInnerX;
  const replyBaseline = panelY + 108;

  drawSpacedText(ctx, "REPLY // 回复", panelInnerX, panelY + 46, {
    font: monoFont(14, 500),
    color: INK_SUBTLE,
    spacing: 2.2,
    maxWidth: 220,
  });

  if (reply?.isAdmin) {
    paintBadge(ctx, "ADMIN · 管理员", panelInnerRight, panelY + 40, {
      size: 11,
      height: 25,
      align: "right",
    });
  } else if (!reply) {
    drawSpacedText(ctx, "AWAITING REPLY", panelInnerRight, panelY + 46, {
      font: monoFont(11, 400),
      color: INK_FAINT,
      spacing: 2.2,
      align: "right",
    });
  }

  const replyOptions: FitTextOptions = {
    maxWidth: panelInnerWidth,
    maxHeight: 172,
    maxLines: 4,
    maxFontSize: 25,
    minFontSize: 16,
    lineHeightRatio: 1.5,
    font: (size) => bodyFont(size, 400),
  };
  const replyText = reply?.content || "还没有收到回复，等管理员回复后这张卡片会更完整。";
  drawFittedText(
    ctx,
    replyText,
    panelInnerX,
    replyBaseline,
    reply ? INK_MUTED : INK_FAINT,
    replyOptions,
  );

  paintHorizontalRule(ctx, panelInnerX, panelY + 286, panelInnerWidth, ROSE_RGB, 0.22);

  if (reply) {
    const replyAuthorBaseline = panelY + 336;
    const replyAuthorCenter = replyAuthorBaseline - 7;
    paintMonogram(ctx, panelInnerX + 18, replyAuthorCenter, 18, reply.authorName, reply.isAdmin);
    const replyDate = formatShareDate(reply.createdAt);
    if (replyDate) {
      drawSpacedText(ctx, replyDate, panelInnerRight, replyAuthorBaseline - 2, {
        font: monoFont(12, 400),
        color: INK_SUBTLE,
        spacing: 1,
        align: "right",
        maxWidth: 180,
      });
    }
    drawBodyText(ctx, reply.authorName, panelInnerX + 50, replyAuthorBaseline, {
      size: 19,
      weight: 600,
      color: INK,
      maxWidth: panelInnerWidth - 180,
    });
  } else {
    drawSpacedText(ctx, "AWAITING REPLY // 等待回复", panelInnerX, panelY + 336, {
      font: monoFont(12, 400),
      color: INK_FAINT,
      spacing: 1.8,
      maxWidth: panelInnerWidth,
    });
  }

  // Column separator ───────────────────────────────────────────────────────
  ctx.save();
  ctx.fillStyle = HUD_LINE_SOFT;
  ctx.fillRect(628, 156, 1, height - 254);
  ctx.restore();

  // Footer ─────────────────────────────────────────────────────────────────
  paintHorizontalRule(ctx, margin + 24, 554, contentRight - margin - 24, ROSE_RGB, 0.32);
  const footerBaseline = 590;
  drawSpacedText(
    ctx,
    displaySiteUrl(data.siteUrl, data.brandLatin.toLowerCase()),
    margin + 24,
    footerBaseline,
    {
      font: monoFont(14, 400),
      color: INK_MUTED,
      spacing: 1.8,
      maxWidth: 700,
    },
  );
  drawSpacedText(ctx, "REPLY CARD", contentRight, footerBaseline, {
    font: monoFont(12, 400),
    color: INK_FAINT,
    spacing: 2.6,
    align: "right",
  });

  paintHudFrame(ctx, width, height, 30, 44);
}

// ── public renderer ────────────────────────────────────────────────────────

async function waitForFonts(): Promise<void> {
  if (typeof document === "undefined") return;
  const fonts = document.fonts;
  if (!fonts || typeof fonts.ready === "undefined") return;
  try {
    await fonts.ready;
  } catch {
    // Font loading failures must never block the card: system fallbacks exist.
  }
}

/**
 * Render the share card into `canvas`. The canvas' intrinsic size is set to
 * the logical card size so `canvas.toBlob()` exports a crisp PNG at 1x.
 */
export async function renderShareCard(
  canvas: HTMLCanvasElement,
  data: ShareCardData,
  format: ShareCardFormat = "portrait",
): Promise<void> {
  if (!canvas || typeof canvas.getContext !== "function") {
    throw new TypeError("renderShareCard 需要一个 canvas 元素");
  }
  const dimensions = SHARE_CARD_DIMENSIONS[format] ?? SHARE_CARD_DIMENSIONS.portrait;
  canvas.width = dimensions.width;
  canvas.height = dimensions.height;

  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context is unavailable");

  await waitForFonts();

  const resolved = resolveData(data);
  ctx.clearRect(0, 0, dimensions.width, dimensions.height);
  paintBackground(ctx, dimensions.width, dimensions.height);
  if (format === "landscape") {
    paintLandscapeCard(ctx, resolved, dimensions.width, dimensions.height);
  } else {
    paintPortraitCard(ctx, resolved, dimensions.width, dimensions.height);
  }
}
