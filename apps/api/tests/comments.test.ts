import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type {
  AdminComment,
  CommentItem,
  CommentLikeResult,
  CommentSubmitResult,
  ListResponse,
  SiteSettings,
} from "@malsa/shared";
import { seedPosts } from "../src/seed/posts.js";
import { createTestApp, devLogin, type TestContext } from "./helpers.js";

const featured = seedPosts.find((post) => post.featured)!;
const postCommentsUrl = `/api/posts/${encodeURIComponent(featured.slug)}/comments`;

interface CommentList {
  data: CommentItem[];
  meta: { page: number; pageSize: number; total: number; totalPages: number };
}

describe("article comments", () => {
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

  async function submit(content: string, parentId?: number) {
    return ctx.app.inject({
      method: "POST",
      url: postCommentsUrl,
      headers: { cookie: memberCookie },
      payload: parentId === undefined ? { content } : { content, parentId },
    });
  }

  it("lists the seeded public comments and requires login to post", async () => {
    const listed = await ctx.app.inject({ method: "GET", url: postCommentsUrl });
    expect(listed.statusCode).toBe(200);
    const body = listed.json<CommentList>();
    expect(body.meta.total).toBeGreaterThanOrEqual(2);
    expect(body.data.every((comment) => comment.targetType === "post")).toBe(true);
    expect(body.data.every((comment) => comment.author.role === "guest")).toBe(true);

    const anonymous = await ctx.app.inject({
      method: "POST",
      url: postCommentsUrl,
      payload: { content: "匿名评论" },
    });
    expect(anonymous.statusCode).toBe(401);
    expect(
      anonymous.json<{ error: { code: string } }>().error.code,
    ).toBe("UNAUTHORIZED");
  });

  it("auto-approves comments by default and attributes them to the account", async () => {
    const created = await submit("账户评论，默认直接发布。");
    expect(created.statusCode).toBe(201);
    const result = created.json<{ data: CommentSubmitResult }>().data;
    expect(result.status).toBe("approved");
    expect(result.comment).not.toBeNull();
    expect(result.comment?.author).toMatchObject({
      displayName: "Dev Member",
      role: "member",
      isAdmin: false,
    });

    const listed = await ctx.app.inject({ method: "GET", url: postCommentsUrl });
    const comment = listed
      .json<CommentList>()
      .data.find((item) => item.id === result.id);
    expect(comment).toBeTruthy();
    expect(comment).not.toHaveProperty("email");
  });

  it("supports one-level reply threads and normalizes replies to replies", async () => {
    const root = (await submit("线程根评论")).json<{ data: CommentSubmitResult }>().data;
    const reply = (
      await ctx.app.inject({
        method: "POST",
        url: `/api/comments/${root.id}/reply`,
        headers: { cookie: memberCookie },
        payload: { content: "第一层回复" },
      })
    ).json<{ data: CommentSubmitResult }>().data;
    expect(reply.comment?.parentId).toBe(root.id);

    const nested = await ctx.app.inject({
      method: "POST",
      url: `/api/comments/${reply.id}/reply`,
      headers: { cookie: memberCookie },
      payload: { content: "回复的回复" },
    });
    expect(nested.statusCode).toBe(201);
    const nestedResult = nested.json<{ data: CommentSubmitResult }>().data;
    expect(nestedResult.comment?.parentId).toBe(root.id);

    const listed = await ctx.app.inject({ method: "GET", url: postCommentsUrl });
    const thread = listed.json<CommentList>().data.find((item) => item.id === root.id);
    expect(thread?.replies).toHaveLength(2);
    expect(thread?.replies.every((item) => item.parentId === root.id)).toBe(true);

    const missingParent = await ctx.app.inject({
      method: "POST",
      url: "/api/comments/999999/reply",
      headers: { cookie: memberCookie },
      payload: { content: "不存在的父评论" },
    });
    expect(missingParent.statusCode).toBe(404);
  });

  it("toggles comment likes per account and exposes them only to signed-in viewers", async () => {
    const comment = (await submit("点赞目标评论")).json<{ data: CommentSubmitResult }>().data;

    const anonymousLike = await ctx.app.inject({
      method: "POST",
      url: `/api/comments/${comment.id}/like`,
    });
    expect(anonymousLike.statusCode).toBe(401);

    const adminLike = await ctx.app.inject({
      method: "POST",
      url: `/api/comments/${comment.id}/like`,
      headers: { cookie: adminCookie },
    });
    expect(adminLike.json<{ data: CommentLikeResult }>().data).toEqual({
      liked: true,
      likeCount: 1,
    });

    const memberLike = await ctx.app.inject({
      method: "POST",
      url: `/api/comments/${comment.id}/like`,
      headers: { cookie: memberCookie },
    });
    expect(memberLike.json<{ data: CommentLikeResult }>().data).toEqual({
      liked: true,
      likeCount: 2,
    });

    const memberView = await ctx.app.inject({
      method: "GET",
      url: `${postCommentsUrl}?pageSize=50`,
      headers: { cookie: memberCookie },
    });
    expect(
      memberView.json<CommentList>().data.find((item) => item.id === comment.id)?.liked,
    ).toBe(true);

    const anonymousView = await ctx.app.inject({
      method: "GET",
      url: `${postCommentsUrl}?pageSize=50`,
    });
    const anonymousItem = anonymousView
      .json<CommentList>()
      .data.find((item) => item.id === comment.id);
    expect(anonymousItem?.liked).toBe(false);
    expect(anonymousItem?.likeCount).toBe(2);

    const unlike = await ctx.app.inject({
      method: "POST",
      url: `/api/comments/${comment.id}/like`,
      headers: { cookie: memberCookie },
    });
    expect(unlike.json<{ data: CommentLikeResult }>().data).toEqual({
      liked: false,
      likeCount: 1,
    });
  });

  it("lets authors and admins delete comments, but not other members", async () => {
    const own = (await submit("作者可删除")).json<{ data: CommentSubmitResult }>().data;
    const ownDelete = await ctx.app.inject({
      method: "DELETE",
      url: `/api/comments/${own.id}`,
      headers: { cookie: memberCookie },
    });
    expect(ownDelete.statusCode).toBe(200);
    const gone = await ctx.app.inject({ method: "GET", url: postCommentsUrl });
    expect(gone.json<CommentList>().data.some((item) => item.id === own.id)).toBe(false);

    const byGuest = await ctx.app.inject({
      method: "DELETE",
      url: "/api/comments/1",
      headers: { cookie: memberCookie },
    });
    expect(byGuest.statusCode).toBe(403);

    const byAdminTarget = (await submit("管理员可删除")).json<{ data: CommentSubmitResult }>()
      .data;
    const adminDelete = await ctx.app.inject({
      method: "DELETE",
      url: `/api/comments/${byAdminTarget.id}`,
      headers: { cookie: adminCookie },
    });
    expect(adminDelete.statusCode).toBe(200);

    const anonymousDelete = await ctx.app.inject({
      method: "DELETE",
      url: `/api/comments/${own.id}`,
    });
    expect(anonymousDelete.statusCode).toBe(401);

    const missing = await ctx.app.inject({
      method: "DELETE",
      url: "/api/comments/999999",
      headers: { cookie: adminCookie },
    });
    expect(missing.statusCode).toBe(404);
  });

  it("moderates pending comments when auto-approve is disabled", async () => {
    const settingsResponse = await ctx.app.inject({
      method: "GET",
      url: "/api/admin/settings",
      headers: { cookie: adminCookie },
    });
    const settings = settingsResponse.json<{ data: SiteSettings }>().data;
    await ctx.app.inject({
      method: "PUT",
      url: "/api/admin/settings",
      headers: { cookie: adminCookie },
      payload: { ...settings, commentAutoApprove: false },
    });

    const created = await submit("这条评论需要审核。");
    expect(created.statusCode).toBe(201);
    const pending = created.json<{ data: CommentSubmitResult }>().data;
    expect(pending.status).toBe("pending");
    expect(pending.message).toContain("审核");

    const publicList = await ctx.app.inject({ method: "GET", url: postCommentsUrl });
    expect(publicList.json<CommentList>().data.some((item) => item.id === pending.id)).toBe(
      false,
    );

    const adminList = await ctx.app.inject({
      method: "GET",
      url: "/api/admin/comments?status=pending&pageSize=50",
      headers: { cookie: adminCookie },
    });
    const pendingItems = adminList.json<ListResponse<AdminComment>>();
    const target = pendingItems.data.find((comment) => comment.id === pending.id);
    expect(target).toBeTruthy();
    expect(target?.status).toBe("pending");
    expect(target?.targetSlug).toBe(featured.slug);
    expect(target?.targetLabel).toBe(featured.title);

    // Pending comments cannot be replied to until approved.
    const prematureReply = await ctx.app.inject({
      method: "POST",
      url: `/api/comments/${pending.id}/reply`,
      headers: { cookie: memberCookie },
      payload: { content: "抢跑回复" },
    });
    expect(prematureReply.statusCode).toBe(400);

    const approved = await ctx.app.inject({
      method: "POST",
      url: `/api/admin/comments/${pending.id}/status`,
      headers: { cookie: adminCookie },
      payload: { status: "approved" },
    });
    expect(approved.statusCode).toBe(200);

    const afterApproval = await ctx.app.inject({ method: "GET", url: postCommentsUrl });
    expect(
      afterApproval.json<CommentList>().data.some((item) => item.id === pending.id),
    ).toBe(true);

    const adminReply = await ctx.app.inject({
      method: "POST",
      url: `/api/admin/comments/${pending.id}/reply`,
      headers: { cookie: adminCookie },
      payload: { content: "管理员回复" },
    });
    expect(adminReply.statusCode).toBe(201);

    const withReply = await ctx.app.inject({ method: "GET", url: postCommentsUrl });
    const thread = withReply.json<CommentList>().data.find((item) => item.id === pending.id);
    const reply = thread?.replies.find((item) => item.content === "管理员回复");
    expect(reply?.author).toMatchObject({ displayName: "Dev Admin", role: "admin", isAdmin: true });

    const removed = await ctx.app.inject({
      method: "DELETE",
      url: `/api/admin/comments/${pending.id}`,
      headers: { cookie: adminCookie },
    });
    expect(removed.statusCode).toBe(200);

    // Restore the default so later tests in this file see pre-moderated comments.
    await ctx.app.inject({
      method: "PUT",
      url: "/api/admin/settings",
      headers: { cookie: adminCookie },
      payload: { ...settings, commentAutoApprove: true },
    });
  });

  it("filters admin comments by status and target type", async () => {
    const pending = await ctx.app.inject({
      method: "GET",
      url: "/api/admin/comments?status=pending&pageSize=50",
      headers: { cookie: adminCookie },
    });
    const pendingBody = pending.json<ListResponse<AdminComment>>();
    expect(pendingBody.data.length).toBeGreaterThan(0);
    expect(pendingBody.data.every((comment) => comment.status === "pending")).toBe(true);

    const guestbook = await ctx.app.inject({
      method: "GET",
      url: "/api/admin/comments?targetType=guestbook&pageSize=50",
      headers: { cookie: adminCookie },
    });
    const guestbookBody = guestbook.json<ListResponse<AdminComment>>();
    expect(guestbookBody.data.length).toBeGreaterThan(0);
    expect(
      guestbookBody.data.every((comment) => comment.targetType === "guestbook"),
    ).toBe(true);
    expect(guestbookBody.data.some((comment) => comment.targetLabel === "留言板")).toBe(true);
  });

  it("silently ignores honeypot submissions", async () => {
    const before = await ctx.app.inject({
      method: "GET",
      url: "/api/admin/comments?pageSize=1",
      headers: { cookie: adminCookie },
    });
    const beforeTotal = before.json<ListResponse<AdminComment>>().meta.total;

    const created = await ctx.app.inject({
      method: "POST",
      url: postCommentsUrl,
      headers: { cookie: memberCookie },
      payload: { content: "spam spam spam", honeypot: "https://spam.example.com" },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json<{ data: CommentSubmitResult }>().data.comment).toBeNull();

    const after = await ctx.app.inject({
      method: "GET",
      url: "/api/admin/comments?pageSize=1",
      headers: { cookie: adminCookie },
    });
    expect(after.json<ListResponse<AdminComment>>().meta.total).toBe(beforeTotal);

    // Replies are protected by the same hidden field.
    const root = (await submit("蜜罐回复的父评论")).json<{ data: CommentSubmitResult }>().data;
    const replyBefore = await ctx.app.inject({
      method: "GET",
      url: "/api/admin/comments?pageSize=1",
      headers: { cookie: adminCookie },
    });
    const replyBeforeTotal = replyBefore.json<ListResponse<AdminComment>>().meta.total;

    const spamReply = await ctx.app.inject({
      method: "POST",
      url: `/api/comments/${root.id}/reply`,
      headers: { cookie: memberCookie },
      payload: { content: "reply spam", honeypot: "http://spam.example" },
    });
    expect(spamReply.statusCode).toBe(201);
    expect(spamReply.json<{ data: CommentSubmitResult }>().data.comment).toBeNull();

    const replyAfter = await ctx.app.inject({
      method: "GET",
      url: "/api/admin/comments?pageSize=1",
      headers: { cookie: adminCookie },
    });
    expect(replyAfter.json<ListResponse<AdminComment>>().meta.total).toBe(replyBeforeTotal);
  });

  it("returns 404 for comments on drafts and unknown posts", async () => {
    const draft = seedPosts.find((post) => post.status === "draft")!;
    const draftComments = await ctx.app.inject({
      method: "GET",
      url: `/api/posts/${encodeURIComponent(draft.slug)}/comments`,
    });
    expect(draftComments.statusCode).toBe(404);

    const unknown = await ctx.app.inject({
      method: "GET",
      url: "/api/posts/no-such-post/comments",
    });
    expect(unknown.statusCode).toBe(404);
  });
});

describe("guestbook", () => {
  let ctx: TestContext;
  let memberCookie: string;

  beforeAll(async () => {
    ctx = await createTestApp();
    memberCookie = (await devLogin(ctx.app, "member")).cookie;
  });

  afterAll(async () => {
    await ctx.close();
  });

  it("lists seeded guestbook messages with their replies", async () => {
    const response = await ctx.app.inject({ method: "GET", url: "/api/guestbook" });
    expect(response.statusCode).toBe(200);
    const body = response.json<CommentList>();
    expect(body.meta.total).toBeGreaterThanOrEqual(3);
    expect(body.data.every((item) => item.targetType === "guestbook")).toBe(true);
    expect(body.data.some((item) => item.replies.length > 0)).toBe(true);
  });

  it("requires login to leave a message", async () => {
    const anonymous = await ctx.app.inject({
      method: "POST",
      url: "/api/guestbook",
      payload: { content: "匿名留言" },
    });
    expect(anonymous.statusCode).toBe(401);
  });

  it("silently ignores guestbook honeypot submissions", async () => {
    const admin = await devLogin(ctx.app, "admin");
    const before = await ctx.app.inject({
      method: "GET",
      url: "/api/admin/comments?pageSize=1",
      headers: { cookie: admin.cookie },
    });
    const beforeTotal = before.json<ListResponse<AdminComment>>().meta.total;

    const spam = await ctx.app.inject({
      method: "POST",
      url: "/api/guestbook",
      headers: { cookie: memberCookie },
      payload: { content: "guestbook spam", honeypot: "https://spam.example.com" },
    });
    expect(spam.statusCode).toBe(201);
    expect(spam.json<{ data: CommentSubmitResult }>().data.comment).toBeNull();

    const after = await ctx.app.inject({
      method: "GET",
      url: "/api/admin/comments?pageSize=1",
      headers: { cookie: admin.cookie },
    });
    expect(after.json<ListResponse<AdminComment>>().meta.total).toBe(beforeTotal);
  });

  it("posts a message and a one-level reply", async () => {
    const created = await ctx.app.inject({
      method: "POST",
      url: "/api/guestbook",
      headers: { cookie: memberCookie },
      payload: { content: "新的留言板消息。" },
    });
    expect(created.statusCode).toBe(201);
    const result = created.json<{ data: CommentSubmitResult }>().data;
    expect(result.status).toBe("approved");
    expect(result.comment?.targetType).toBe("guestbook");

    const reply = await ctx.app.inject({
      method: "POST",
      url: `/api/comments/${result.id}/reply`,
      headers: { cookie: memberCookie },
      payload: { content: "对留言的回复。" },
    });
    expect(reply.statusCode).toBe(201);
    const replyResult = reply.json<{ data: CommentSubmitResult }>().data;
    expect(replyResult.comment?.parentId).toBe(result.id);

    const replyToReply = await ctx.app.inject({
      method: "POST",
      url: `/api/comments/${replyResult.comment!.id}/reply`,
      headers: { cookie: memberCookie },
      payload: { content: "再回复一次。" },
    });
    expect(replyToReply.statusCode).toBe(201);
    expect(
      replyToReply.json<{ data: CommentSubmitResult }>().data.comment?.parentId,
    ).toBe(result.id);

    const listed = await ctx.app.inject({ method: "GET", url: "/api/guestbook?pageSize=50" });
    const message = listed
      .json<CommentList>()
      .data.find((item) => item.id === result.id);
    expect(message?.replies).toHaveLength(2);
  });
});
