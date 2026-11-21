import { describe, expect, it } from "vitest";
import { COVER_TONES } from "@malsa/shared";
import { COVER_TONE_META } from "./cover";
import { formatDate, formatNumber, readingLabel, timeAgo } from "./format";

describe("format helpers", () => {
  it("formats dates and handles missing values", () => {
    expect(formatDate(null)).toBe("尚未发布");
    expect(formatDate("not-a-date")).toBe("");
    expect(formatDate("2026-11-16T02:40:00.000Z", "long")).toMatch(/2026/);
    expect(formatDate("2026-11-16T02:40:00.000Z", "short")).toMatch(/月/);
  });

  it("describes recent times", () => {
    expect(timeAgo(new Date().toISOString())).toBe("刚刚");
    const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();
    expect(timeAgo(fiveMinutesAgo)).toContain("分钟前");
  });

  it("formats numbers and reading labels", () => {
    expect(formatNumber(12345)).toBe("12,345");
    expect(readingLabel(0)).toBe("约 1 分钟阅读");
    expect(readingLabel(6)).toBe("约 6 分钟阅读");
  });
});

describe("cover tone metadata", () => {
  it("describes every tone", () => {
    for (const tone of COVER_TONES) {
      expect(COVER_TONE_META[tone].label.length).toBeGreaterThan(0);
      expect(COVER_TONE_META[tone].hint.length).toBeGreaterThan(0);
    }
  });
});
