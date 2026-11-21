import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ListResponse, PostDetail, PostSummary, SitePayload, TagWithCount } from "@malsa/shared";
import { seedPosts } from "../src/seed/posts.js";
import { createTestApp, type TestContext } from "./helpers.js";

const published = seedPosts.filter((post) => post.status === "published");
const featured = seedPosts.find((post) => post.featured)!;
const draft = seedPosts.find((post) => post.status === "draft")!;

describe("public API", () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await ctx.close();
  });

  it("reports health", async () => {
    const response = await ctx.app.inject({ method: "GET", url: "/api/health" });
    expect(response.statusCode).toBe(200);
    expect(response.json<{ data: { ok: boolean } }>().data.ok).toBe(true);
  });

  it("returns site settings and stats", async () => {
    const response = await ctx.app.inject({ method: "GET", url: "/api/site" });
    expect(response.statusCode).toBe(200);
    const payload = response.json<{ data: SitePayload }>().data;
    expect(payload.settings.siteTitle).toBe("Malsa の 小窝");
    expect(payload.stats.posts).toBe(published.length);
    expect(payload.stats.words).toBeGreaterThan(1000);
  });

  it("lists published posts with pagination meta", async () => {
    const response = await ctx.app.inject({ method: "GET", url: "/api/posts?pageSize=3" });
    expect(response.statusCode).toBe(200);
    const body = response.json<ListResponse<PostSummary>>();
    expect(body.data).toHaveLength(3);
    expect(body.meta.total).toBe(published.length);
    expect(body.meta.totalPages).toBe(2);
    expect(body.data[0]?.title).toBe(featured.title);
  });

  it("searches Chinese content and titles", async () => {
    const response = await ctx.app.inject({
      method: "GET",
      url: `/api/posts?q=${encodeURIComponent("动效")}`,
    });
    expect(response.statusCode).toBe(200);
    const body = response.json<ListResponse<PostSummary>>();
    expect(body.data.length).toBeGreaterThan(0);
    expect(body.data.some((post) => post.title.includes("动效"))).toBe(true);
  });

  it("filters by tag slug", async () => {
    const tagsResponse = await ctx.app.inject({ method: "GET", url: "/api/tags" });
    const tags = tagsResponse.json<{ data: TagWithCount[] }>().data;
    expect(tags.length).toBeGreaterThan(0);
    const first = tags[0]!;
    const response = await ctx.app.inject({
      method: "GET",
      url: `/api/posts?tag=${encodeURIComponent(first.slug)}`,
    });
    const body = response.json<ListResponse<PostSummary>>();
    expect(body.meta.total).toBe(first.count);
    expect(body.data.every((post) => post.tags.some((tag) => tag.slug === first.slug))).toBe(true);
  });

  it("returns a post detail with tags, content, neighbors and a visitor cookie", async () => {
    const response = await ctx.app.inject({
      method: "GET",
      url: `/api/posts/${encodeURIComponent(featured.slug)}`,
    });
    expect(response.statusCode).toBe(200);
    expect(response.headers["set-cookie"]).toBeDefined();
    const detail = response.json<{ data: PostDetail }>().data;
    expect(detail.slug).toBe(featured.slug);
    expect(detail.content.length).toBeGreaterThan(100);
    expect(detail.tags.length).toBeGreaterThan(0);
    expect(detail.liked).toBe(false);
    expect(detail.prev !== null || detail.next !== null).toBe(true);
  });

  it("hides drafts from the public API", async () => {
    const list = await ctx.app.inject({ method: "GET", url: "/api/posts?pageSize=24" });
    const body = list.json<ListResponse<PostSummary>>();
    expect(body.data.some((post) => post.slug === draft.slug)).toBe(false);

    const detail = await ctx.app.inject({
      method: "GET",
      url: `/api/posts/${encodeURIComponent(draft.slug)}`,
    });
    expect(detail.statusCode).toBe(404);
  });

  it("returns related posts", async () => {
    const response = await ctx.app.inject({
      method: "GET",
      url: `/api/posts/${encodeURIComponent(featured.slug)}/related`,
    });
    expect(response.statusCode).toBe(200);
    const body = response.json<{ data: PostSummary[] }>();
    expect(body.data.length).toBeGreaterThan(0);
    expect(body.data.every((post) => post.slug !== featured.slug)).toBe(true);
  });

  it("groups the archive and counts tags", async () => {
    const archive = await ctx.app.inject({ method: "GET", url: "/api/archive" });
    expect(archive.statusCode).toBe(200);
    const years = archive.json<{ data: { count: number; months: unknown[] }[] }>().data;
    expect(years.reduce((sum, year) => sum + year.count, 0)).toBe(published.length);

    const tags = await ctx.app.inject({ method: "GET", url: "/api/tags" });
    const list = tags.json<{ data: TagWithCount[] }>().data;
    expect(list.every((tag) => tag.count > 0)).toBe(true);
  });

  it("serves RSS, sitemap and robots", async () => {
    const rss = await ctx.app.inject({ method: "GET", url: "/rss.xml" });
    expect(rss.statusCode).toBe(200);
    expect(rss.headers["content-type"]).toContain("application/rss+xml");
    expect(rss.body).toContain("<rss version=\"2.0\"");
    expect(rss.body).toContain(featured.title);

    const sitemap = await ctx.app.inject({ method: "GET", url: "/sitemap.xml" });
    expect(sitemap.statusCode).toBe(200);
    expect(sitemap.body).toContain("<urlset");

    const robots = await ctx.app.inject({ method: "GET", url: "/robots.txt" });
    expect(robots.statusCode).toBe(200);
    expect(robots.body).toContain("Sitemap:");
  });

  it("returns 404 JSON for unknown API routes", async () => {
    const response = await ctx.app.inject({ method: "GET", url: "/api/nope" });
    expect(response.statusCode).toBe(404);
    expect(response.json<{ error: { code: string } }>().error.code).toBe("NOT_FOUND");
  });
});
