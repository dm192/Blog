import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PostDetail } from "@malsa/shared";
import { seedPosts } from "../src/seed/posts.js";
import {
  cookieValue,
  createTestApp,
  devLogin,
  type TestContext,
} from "./helpers.js";

const featured = seedPosts.find((post) => post.featured)!;
const draft = seedPosts.find((post) => post.status === "draft")!;
const featuredUrl = `/api/posts/${encodeURIComponent(featured.slug)}`;

async function getVisitorCookie(ctx: TestContext): Promise<string> {
  const response = await ctx.app.inject({ method: "GET", url: featuredUrl });
  const value = cookieValue(response, "malsa_vid");
  if (!value) throw new Error("visitor cookie missing");
  return value;
}

describe("visitor likes and views", () => {
  let ctx: TestContext;
  let visitor: string;

  beforeAll(async () => {
    ctx = await createTestApp();
    visitor = await getVisitorCookie(ctx);
  });

  afterAll(async () => {
    await ctx.close();
  });

  it("toggles an article like once per visitor and remembers it", async () => {
    const cookies = { malsa_vid: visitor };
    const first = await ctx.app.inject({
      method: "POST",
      url: `${featuredUrl}/like`,
      cookies,
    });
    expect(first.statusCode).toBe(200);
    const firstResult = first.json<{ data: { liked: boolean; likes: number } }>().data;
    expect(firstResult.liked).toBe(true);
    expect(firstResult.likes).toBeGreaterThan(0);

    const detail = await ctx.app.inject({ method: "GET", url: featuredUrl, cookies });
    expect(detail.json<{ data: PostDetail }>().data.liked).toBe(true);

    const second = await ctx.app.inject({
      method: "POST",
      url: `${featuredUrl}/like`,
      cookies,
    });
    const secondResult = second.json<{ data: { liked: boolean; likes: number } }>().data;
    expect(secondResult.liked).toBe(false);
    expect(secondResult.likes).toBe(firstResult.likes - 1);
  });

  it("assigns a stable visitor cookie to anonymous readers", async () => {
    const first = await ctx.app.inject({ method: "GET", url: featuredUrl });
    const second = await ctx.app.inject({ method: "GET", url: featuredUrl });
    const firstCookie = cookieValue(first, "malsa_vid");
    const secondCookie = cookieValue(second, "malsa_vid");
    expect(firstCookie).toMatch(/^[a-f0-9]{32}$/);
    expect(secondCookie).toMatch(/^[a-f0-9]{32}$/);
    expect(firstCookie).not.toBe(secondCookie);

    const withCookie = await ctx.app.inject({
      method: "GET",
      url: featuredUrl,
      cookies: { malsa_vid: firstCookie! },
    });
    expect(cookieValue(withCookie, "malsa_vid")).toBeUndefined();
  });

  it("counts a view once per visitor per day", async () => {
    const cookies = { malsa_vid: visitor };
    const first = await ctx.app.inject({
      method: "POST",
      url: `${featuredUrl}/view`,
      cookies,
    });
    const second = await ctx.app.inject({
      method: "POST",
      url: `${featuredUrl}/view`,
      cookies,
    });
    const firstViews = first.json<{ data: { views: number } }>().data.views;
    const secondViews = second.json<{ data: { views: number } }>().data.views;
    expect(secondViews).toBe(firstViews);
  });

  it("returns 404 when liking or viewing a draft anonymously", async () => {
    const draftUrl = `/api/posts/${encodeURIComponent(draft.slug)}`;
    const like = await ctx.app.inject({ method: "POST", url: `${draftUrl}/like` });
    expect(like.statusCode).toBe(404);
    const view = await ctx.app.inject({ method: "POST", url: `${draftUrl}/view` });
    expect(view.statusCode).toBe(404);
  });
});

describe("draft visibility", () => {
  let ctx: TestContext;
  let adminCookie: string;
  let memberCookie: string;

  beforeAll(async () => {
    ctx = await createTestApp();
    adminCookie = (await devLogin(ctx.app, "admin")).cookie;
    memberCookie = (await devLogin(ctx.app, "member")).cookie;
  });

  afterAll(async () => {
    await ctx.close();
  });

  it("hides drafts from anonymous readers and shows them to admins", async () => {
    const draftUrl = `/api/posts/${encodeURIComponent(draft.slug)}`;

    const anonymous = await ctx.app.inject({ method: "GET", url: draftUrl });
    expect(anonymous.statusCode).toBe(404);

    const member = await ctx.app.inject({
      method: "GET",
      url: draftUrl,
      headers: { cookie: memberCookie },
    });
    expect(member.statusCode).toBe(404);

    const admin = await ctx.app.inject({
      method: "GET",
      url: draftUrl,
      headers: { cookie: adminCookie },
    });
    expect(admin.statusCode).toBe(200);
    expect(admin.json<{ data: PostDetail }>().data.status).toBe("draft");

    const related = await ctx.app.inject({
      method: "GET",
      url: `${draftUrl}/related`,
      headers: { cookie: adminCookie },
    });
    expect(related.statusCode).toBe(200);

    const memberRelated = await ctx.app.inject({
      method: "GET",
      url: `${draftUrl}/related`,
      headers: { cookie: memberCookie },
    });
    expect(memberRelated.statusCode).toBe(404);
  });
});
