import { describe, expect, it } from "vitest";
import {
  COVER_TONES,
  countWords,
  escapeLikePattern,
  escapeXml,
  excerptFromMarkdown,
  isHttpUrl,
  paginationMeta,
  pickCoverTone,
  readingMinutes,
  readingMinutesFromWords,
  slugify,
  toPositiveInt,
  uniqueSlug,
} from "./index.js";

describe("stripMarkdown / countWords", () => {
  it("counts CJK characters and latin words separately", () => {
    expect(countWords("你好世界 hello world")).toBe(6);
  });

  it("ignores fenced code blocks", () => {
    const markdown = "前文\n\n```ts\nconst hello = 'world';\n```\n\n后文";
    expect(countWords(markdown)).toBe(4);
  });

  it("ignores tilde fenced code blocks and inline code", () => {
    expect(countWords("~~~ts\nconst a = 1;\n~~~\n正文 `inline` 内容")).toBe(4);
  });

  it("strips links but keeps their label", () => {
    expect(countWords("阅读[这篇文章](https://example.com)吧")).toBe(7);
  });

  it("never reports less than one minute", () => {
    expect(readingMinutes("")).toBe(1);
    expect(readingMinutesFromWords(0)).toBe(1);
    expect(readingMinutesFromWords(640)).toBe(2);
  });
});

describe("excerptFromMarkdown", () => {
  it("flattens markdown and ellipsizes long text", () => {
    const excerpt = excerptFromMarkdown("# 标题\n\n**简介**在这里，还有一些内容。", 10);
    expect(excerpt.endsWith("…")).toBe(true);
    expect(excerpt.length).toBeLessThanOrEqual(10);
  });

  it("keeps short text unchanged", () => {
    expect(excerptFromMarkdown("**你好** 世界")).toBe("你好 世界");
  });
});

describe("slugify", () => {
  it("creates ascii slugs", () => {
    expect(slugify("Hello, World!")).toBe("hello-world");
  });

  it("keeps CJK characters", () => {
    expect(slugify("Malsa の 小窝")).toBe("malsa-の-小窝");
    expect(slugify("我的第一篇博客")).toBe("我的第一篇博客");
  });

  it("falls back when nothing survives", () => {
    expect(slugify("!!! ???")).toBe("post");
    expect(slugify("")).toBe("post");
  });

  it("adds a numeric suffix when taken", () => {
    const taken = new Set(["hello-world", "hello-world-2"]);
    expect(uniqueSlug("Hello World", (slug) => taken.has(slug))).toBe("hello-world-3");
  });
});

describe("misc utilities", () => {
  it("escapes XML", () => {
    expect(escapeXml(`<a href="x">'&'</a>`)).toBe(
      "&lt;a href=&quot;x&quot;&gt;&apos;&amp;&apos;&lt;/a&gt;",
    );
  });

  it("escapes LIKE wildcards", () => {
    expect(escapeLikePattern("100%_off\\")).toBe("100\\%\\_off\\\\");
  });

  it("builds pagination meta", () => {
    expect(paginationMeta(2, 10, 25)).toEqual({ page: 2, pageSize: 10, total: 25, totalPages: 3 });
    expect(paginationMeta(1, 10, 0).totalPages).toBe(0);
  });

  it("validates http urls", () => {
    expect(isHttpUrl("https://example.com")).toBe(true);
    expect(isHttpUrl("javascript:alert(1)")).toBe(false);
    expect(isHttpUrl("not a url")).toBe(false);
  });

  it("picks a deterministic cover tone", () => {
    const tone = pickCoverTone("hello-world");
    expect(COVER_TONES).toContain(tone);
    expect(pickCoverTone("hello-world")).toBe(tone);
  });

  it("coerces bounded integers", () => {
    expect(toPositiveInt("3", 1)).toBe(3);
    expect(toPositiveInt(undefined, 9)).toBe(9);
    expect(toPositiveInt("-4", 2, 1, 24)).toBe(1);
    expect(toPositiveInt("999", 9, 1, 24)).toBe(24);
    expect(toPositiveInt("abc", 7)).toBe(7);
  });
});
