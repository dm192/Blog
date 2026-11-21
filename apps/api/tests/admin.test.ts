import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type {
  ListResponse,
  PostDetail,
  PostSummary,
  SiteSettings,
  Tag,
  UploadResult,
} from "@malsa/shared";
import { seedPosts } from "../src/seed/posts.js";
import {
  PNG_BYTES,
  cookieHeader,
  createAccountSession,
  createPostAsAdmin,
  createTestApp,
  devLogin,
  multipartBody,
  type TestContext,
} from "./helpers.js";

const published = seedPosts.filter((post) => post.status === "published");
const featured = seedPosts.find((post) => post.featured)!;
const draft = seedPosts.find((post) => post.status === "draft")!;

describe("admin content management", () => {
  let ctx: TestContext;
  let cookie: string;

  beforeAll(async () => {
    ctx = await createTestApp();
    cookie = (await devLogin(ctx.app, "admin")).cookie;
  });

  afterAll(async () => {
    await ctx.close();
  });

  it("validates post input", async () => {
    const response = await createPostAsAdmin(ctx.app, cookie, { title: "  " });
    expect(response.statusCode).toBe(400);
    const body = response.json<{ error: { fields?: Record<string, string> } }>();
    expect(body.error.fields?.title).toBeTruthy();
  });

  it("creates, edits, publishes and deletes a post", async () => {
    const created = await createPostAsAdmin(ctx.app, cookie, {
      title: "一篇新的测试文章",
      content: "## 第一节\n\n正文内容，包含 **Markdown**。",
      tags: ["测试标签"],
    });
    expect(created.statusCode).toBe(201);
    const post = created.json<{ data: PostDetail }>().data;
    expect(post.status).toBe("draft");
    expect(post.tags.map((tag) => tag.name)).toContain("测试标签");
    expect(post.summary.length).toBeGreaterThan(0);

    const publicSearch = await ctx.app.inject({
      method: "GET",
      url: `/api/posts?q=${encodeURIComponent("新的测试")}`,
    });
    expect(publicSearch.json<ListResponse<PostSummary>>().meta.total).toBe(0);

    const adminList = await ctx.app.inject({
      method: "GET",
      url: `/api/admin/posts?status=draft&q=${encodeURIComponent("新的测试")}`,
      headers: { cookie },
    });
    expect(adminList.statusCode).toBe(200);
    expect(
      adminList.json<ListResponse<PostSummary>>().data.some((item) => item.id === post.id),
    ).toBe(true);

    const updated = await ctx.app.inject({
      method: "PUT",
      url: `/api/admin/posts/${post.id}`,
      headers: { cookie },
      payload: {
        title: "更新后的测试文章",
        content: "## 第一节\n\n更新后的正文。",
        tags: ["测试标签"],
        status: "published",
      },
    });
    expect(updated.statusCode).toBe(200);
    const updatedPost = updated.json<{ data: PostDetail }>().data;
    expect(updatedPost.status).toBe("published");
    expect(updatedPost.title).toBe("更新后的测试文章");
    expect(updatedPost.summary.length).toBeGreaterThan(0);
    expect(updatedPost.publishedAt).toBeTruthy();

    const publicDetail = await ctx.app.inject({
      method: "GET",
      url: `/api/posts/${encodeURIComponent(updatedPost.slug)}`,
    });
    expect(publicDetail.statusCode).toBe(200);

    const unpublished = await ctx.app.inject({
      method: "POST",
      url: `/api/admin/posts/${post.id}/status`,
      headers: { cookie },
      payload: { status: "draft" },
    });
    expect(unpublished.statusCode).toBe(200);
    expect(unpublished.json<{ data: PostDetail }>().data.status).toBe("draft");

    const publicAfterUnpublish = await ctx.app.inject({
      method: "GET",
      url: `/api/posts/${encodeURIComponent(updatedPost.slug)}`,
    });
    expect(publicAfterUnpublish.statusCode).toBe(404);

    const removed = await ctx.app.inject({
      method: "DELETE",
      url: `/api/admin/posts/${post.id}`,
      headers: { cookie },
    });
    expect(removed.statusCode).toBe(200);
    const missing = await ctx.app.inject({
      method: "GET",
      url: `/api/admin/posts/${post.id}`,
      headers: { cookie },
    });
    expect(missing.statusCode).toBe(404);
  });

  it("manages tags", async () => {
    const created = await ctx.app.inject({
      method: "POST",
      url: "/api/admin/tags",
      headers: { cookie },
      payload: { name: "新测试标签" },
    });
    expect(created.statusCode).toBe(201);
    const tag = created.json<{ data: Tag }>().data;

    const duplicate = await ctx.app.inject({
      method: "POST",
      url: "/api/admin/tags",
      headers: { cookie },
      payload: { name: "新测试标签" },
    });
    expect(duplicate.statusCode).toBe(409);

    const renamed = await ctx.app.inject({
      method: "PUT",
      url: `/api/admin/tags/${tag.id}`,
      headers: { cookie },
      payload: { name: "重命名标签" },
    });
    expect(renamed.statusCode).toBe(200);
    expect(renamed.json<{ data: Tag }>().data.name).toBe("重命名标签");

    const deleted = await ctx.app.inject({
      method: "DELETE",
      url: `/api/admin/tags/${tag.id}`,
      headers: { cookie },
    });
    expect(deleted.statusCode).toBe(200);
  });

  it("uploads an image for post content", async () => {
    const body = multipartBody({
      filename: "cover.png",
      contentType: "image/png",
      content: PNG_BYTES,
    });
    const uploaded = await ctx.app.inject({
      method: "POST",
      url: "/api/admin/upload",
      headers: { cookie, ...body.headers },
      payload: body.payload,
    });
    expect(uploaded.statusCode).toBe(200);
    const result = uploaded.json<{ data: UploadResult }>().data;
    expect(result.url).toMatch(/^\/uploads\/[a-f0-9]{24}\.png$/);

    const file = await ctx.app.inject({ method: "GET", url: result.url });
    expect(file.statusCode).toBe(200);
    expect(file.rawPayload.equals(PNG_BYTES)).toBe(true);
  });

  it("rejects uploads from non-admins", async () => {
    const member = await devLogin(ctx.app, "member");
    const body = multipartBody({
      filename: "cover.png",
      contentType: "image/png",
      content: PNG_BYTES,
    });
    const response = await ctx.app.inject({
      method: "POST",
      url: "/api/admin/upload",
      headers: { cookie: member.cookie, ...body.headers },
      payload: body.payload,
    });
    expect(response.statusCode).toBe(403);
  });
});

describe("admin settings and stats", () => {
  let ctx: TestContext;
  let cookie: string;

  beforeAll(async () => {
    ctx = await createTestApp();
    cookie = (await devLogin(ctx.app, "admin")).cookie;
  });

  afterAll(async () => {
    await ctx.close();
  });

  it("updates site settings with validation and reflects them publicly", async () => {
    const current = await ctx.app.inject({
      method: "GET",
      url: "/api/admin/settings",
      headers: { cookie },
    });
    expect(current.statusCode).toBe(200);
    const settings = current.json<{ data: SiteSettings }>().data;
    expect(settings.commentAutoApprove).toBe(true);

    const updated = await ctx.app.inject({
      method: "PUT",
      url: "/api/admin/settings",
      headers: { cookie },
      payload: { ...settings, siteTitle: "测试中的小窝", commentAutoApprove: false },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json<{ data: SiteSettings }>().data.commentAutoApprove).toBe(false);

    const publicSite = await ctx.app.inject({ method: "GET", url: "/api/site" });
    const publicSettings = publicSite.json<{ data: { settings: SiteSettings } }>().data.settings;
    expect(publicSettings.siteTitle).toBe("测试中的小窝");
    expect(publicSettings.commentAutoApprove).toBe(false);

    const invalid = await ctx.app.inject({
      method: "PUT",
      url: "/api/admin/settings",
      headers: { cookie },
      payload: { ...settings, siteUrl: "javascript:alert(1)" },
    });
    expect(invalid.statusCode).toBe(400);
  });

  it("returns admin stats with the seeded demo data", async () => {
    const response = await ctx.app.inject({
      method: "GET",
      url: "/api/admin/stats",
      headers: { cookie },
    });
    expect(response.statusCode).toBe(200);
    const stats = response.json<{
      data: {
        totals: { posts: number; drafts: number; comments: number; pendingComments: number };
        viewTrend: unknown[];
        recentComments: unknown[];
      };
    }>().data;
    expect(stats.totals.posts).toBe(seedPosts.length);
    expect(stats.totals.drafts).toBe(1);
    expect(stats.totals.comments).toBeGreaterThan(0);
    expect(stats.totals.pendingComments).toBe(3);
    expect(stats.viewTrend).toHaveLength(14);
    expect(stats.recentComments.length).toBeGreaterThan(0);
  });

  it("lists posts for administrators including drafts", async () => {
    const response = await ctx.app.inject({
      method: "GET",
      url: "/api/admin/posts?pageSize=50",
      headers: { cookie },
    });
    expect(response.statusCode).toBe(200);
    const body = response.json<ListResponse<PostSummary>>();
    expect(body.meta.total).toBe(seedPosts.length);
    expect(body.data.some((post) => post.slug === draft.slug)).toBe(true);
    expect(body.data.some((post) => post.slug === featured.slug)).toBe(true);
    expect(published.length).toBeGreaterThan(0);
  });
});

describe("admin routes reject other accounts", () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await ctx.close();
  });

  it("rejects an ordinary member account created directly in the store", async () => {
    const secondary = createAccountSession(ctx, {
      displayName: "Secondary Member",
      role: "member",
    });
    const response = await ctx.app.inject({
      method: "GET",
      url: "/api/admin/stats",
      headers: { cookie: secondary.cookie },
    });
    expect(response.statusCode).toBe(403);

    const providerHeaders = await ctx.app.inject({
      method: "GET",
      url: "/api/admin/auth/providers",
      headers: { cookie: secondary.cookie },
    });
    expect(providerHeaders.statusCode).toBe(403);

    const anonymous = await ctx.app.inject({
      method: "POST",
      url: "/api/admin/posts",
      payload: { title: "nope" },
    });
    expect(anonymous.statusCode).toBe(401);
    expect(cookieHeader(anonymous, "malsa_session")).toBeUndefined();
  });
});
