import { describe, expect, it } from "vitest";
import {
  fitTextLines,
  formatShareDate,
  SHARE_CARD_DIMENSIONS,
  wrapText,
  type ShareCardData,
} from "./share-card";

/** Deterministic fake metrics: every character is 10px wide. */
const charMeasure = (text: string) => Array.from(text).length * 10;

describe("wrapText", () => {
  it("wraps Latin words on spaces", () => {
    expect(wrapText("hello world", 55, charMeasure)).toEqual(["hello", "world"]);
    expect(wrapText("hello world", 200, charMeasure)).toEqual(["hello world"]);
  });

  it("wraps CJK characters between glyphs", () => {
    expect(wrapText("你好世界", 20, charMeasure)).toEqual(["你好", "世界"]);
  });

  it("keeps CJK closing punctuation off the start of the next line", () => {
    const lines = wrapText("你好，世界", 20, charMeasure);
    expect(lines).toEqual(["你", "好，", "世界"]);
    for (const line of lines) expect(line.startsWith("，")).toBe(false);
  });

  it("hard-breaks a single token that is wider than the line", () => {
    expect(wrapText("abcdefgh", 35, charMeasure)).toEqual(["abc", "def", "gh"]);
  });

  it("preserves explicit newlines and blank paragraphs", () => {
    expect(wrapText("a\n\nb", 100, charMeasure)).toEqual(["a", "", "b"]);
    expect(wrapText("第一行\r\n第二行", 100, charMeasure)).toEqual(["第一行", "第二行"]);
  });

  it("never emits a line wider than maxWidth", () => {
    const text =
      "把灵感、代码与生活，收进一间会发光的房间。 A very long sentence with several ordinary words inside it.";
    const lines = wrapText(text, 100, charMeasure);
    for (const line of lines) {
      expect(charMeasure(line)).toBeLessThanOrEqual(100);
      expect(line).toBe(line.trim());
    }
  });

  it("survives degenerate widths and empty input", () => {
    expect(wrapText("abc", 0, charMeasure)).toEqual(["a", "b", "c"]);
    expect(wrapText("abc", -20, charMeasure)).toEqual(["a", "b", "c"]);
    expect(wrapText("abc", Number.NaN, charMeasure)).toEqual(["a", "b", "c"]);
    expect(wrapText("", 100, charMeasure)).toEqual([""]);
    expect(wrapText("   ", 100, charMeasure)).toEqual([""]);
  });

  it("supports proportionally measured fonts", () => {
    // Wide uppercase letters cost 12px, everything else costs 6px.
    const measure = (text: string) =>
      Array.from(text).reduce((total, char) => total + (/[A-Z]/.test(char) ? 12 : 6), 0);
    const lines = wrapText("MALSA の 小窝", 60, measure);
    for (const line of lines) expect(measure(line)).toBeLessThanOrEqual(60);
    expect(lines.join("").replace(/\s/g, "")).toBe("MALSAの小窝");
  });
});

describe("fitTextLines", () => {
  it("keeps every line when the budget is not exceeded", () => {
    const lines = ["一", "二", "三"];
    const fitted = fitTextLines(lines, 4);
    expect(fitted).toEqual(lines);
    expect(fitted).not.toBe(lines);
  });

  it("truncates with an ellipsis and never mutates the input", () => {
    const lines = ["一", "二", "三", "四"];
    expect(fitTextLines(lines, 2)).toEqual(["一", "二…"]);
    expect(lines).toEqual(["一", "二", "三", "四"]);
  });

  it("clamps impossible budgets to at least one line", () => {
    expect(fitTextLines(["a", "b", "c"], 0)).toEqual(["a…"]);
    expect(fitTextLines(["a", "b", "c"], -3)).toEqual(["a…"]);
    expect(fitTextLines([], 3)).toEqual([]);
  });
});

describe("formatShareDate", () => {
  it("formats a valid ISO timestamp as YYYY.MM.DD in local time", () => {
    const local = new Date(2026, 10, 21, 9, 5, 0);
    expect(formatShareDate(local.toISOString())).toBe("2026.11.21");
    expect(formatShareDate(new Date(2026, 0, 2, 23, 59).toISOString())).toBe("2026.01.02");
  });

  it("accepts ISO strings regardless of the visitor timezone shape", () => {
    expect(formatShareDate("2026-11-16T02:40:00.000Z")).toMatch(/^\d{4}\.\d{2}\.\d{2}$/);
  });

  it("returns an empty string for missing or invalid values", () => {
    expect(formatShareDate("")).toBe("");
    expect(formatShareDate(null)).toBe("");
    expect(formatShareDate(undefined)).toBe("");
    expect(formatShareDate("not-a-date")).toBe("");
  });
});

describe("share card contract", () => {
  it("keeps the documented export dimensions", () => {
    expect(SHARE_CARD_DIMENSIONS.portrait).toEqual({ width: 1080, height: 1440 });
    expect(SHARE_CARD_DIMENSIONS.landscape).toEqual({ width: 1200, height: 630 });
  });

  it("accepts the public ShareCardData shape", () => {
    const data: ShareCardData = {
      siteTitle: "Malsa の 小窝",
      brandLatin: "MALSA",
      siteUrl: "https://example.com",
      message: {
        content: "留言内容",
        authorName: "访客",
        isAdmin: false,
        createdAt: "2026-11-21T02:40:00.000Z",
      },
      reply: {
        content: "回复内容",
        authorName: "Malsa",
        isAdmin: true,
        createdAt: "2026-11-21T03:00:00.000Z",
      },
    };
    expect(data.reply?.isAdmin).toBe(true);
  });
});
