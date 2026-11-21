import { describe, expect, it } from "vitest";
import {
  DEFAULT_SITE_SETTINGS,
  commentInputSchema,
  mergeSiteSettings,
  postInputSchema,
  siteSettingsSchema,
  tagInputSchema,
} from "./index.js";

describe("postInputSchema", () => {
  it("applies defaults to a minimal post", () => {
    const result = postInputSchema.parse({ title: " 你好 " });
    expect(result.title).toBe("你好");
    expect(result.slug).toBe("");
    expect(result.status).toBe("draft");
    expect(result.coverTone).toBe("aurora");
    expect(result.featured).toBe(false);
    expect(result.tags).toEqual([]);
  });

  it("rejects an empty title", () => {
    expect(postInputSchema.safeParse({ title: "   " }).success).toBe(false);
  });

  it("rejects unsafe cover urls", () => {
    expect(postInputSchema.safeParse({ title: "x", coverUrl: "javascript:alert(1)" }).success).toBe(
      false,
    );
    expect(postInputSchema.safeParse({ title: "x", coverUrl: "/uploads/a.png" }).success).toBe(true);
  });

  it("rejects more than eight tags", () => {
    const tags = Array.from({ length: 9 }, (_, index) => `tag-${index}`);
    expect(postInputSchema.safeParse({ title: "x", tags }).success).toBe(false);
  });
});

describe("commentInputSchema", () => {
  it("accepts account-authored comments", () => {
    const result = commentInputSchema.parse({ content: "  写得真好 ", parentId: 12 });
    expect(result.content).toBe("写得真好");
    expect(result.parentId).toBe(12);
  });

  it("rejects empty content", () => {
    expect(commentInputSchema.safeParse({ content: "   " }).success).toBe(false);
    expect(commentInputSchema.safeParse({ content: "x".repeat(2001) }).success).toBe(false);
  });
});

describe("tagInputSchema", () => {
  it("accepts tag names", () => {
    expect(tagInputSchema.parse({ name: " 前端 " }).name).toBe("前端");
  });
});

describe("site settings", () => {
  it("ships valid defaults", () => {
    expect(siteSettingsSchema.safeParse(DEFAULT_SITE_SETTINGS).success).toBe(true);
    expect(DEFAULT_SITE_SETTINGS.brandLatin).toBeTruthy();
    expect(DEFAULT_SITE_SETTINGS.brandSubtitle).toBeTruthy();
    expect(DEFAULT_SITE_SETTINGS.introSubtitle).toBeTruthy();
  });

  it("merges stored values over defaults", () => {
    const settings = mergeSiteSettings({
      siteTitle: "新标题",
      commentAutoApprove: true,
      unknownKey: "ignored",
    });
    expect(settings.siteTitle).toBe("新标题");
    expect(settings.commentAutoApprove).toBe(true);
    expect(settings.authorName).toBe(DEFAULT_SITE_SETTINGS.authorName);
  });

  it("falls back entirely when stored settings are invalid", () => {
    const settings = mergeSiteSettings({ siteTitle: "", siteUrl: "javascript:alert(1)" });
    expect(settings).toEqual(DEFAULT_SITE_SETTINGS);
  });
});
