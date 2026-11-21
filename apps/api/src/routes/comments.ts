import {
  commentInputSchema,
  paginationMeta,
  toPositiveInt,
  type CommentItem,
  type CommentSubmitResult,
  type CommentTargetType,
} from "@malsa/shared";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { hashIp } from "../auth.js";
import { badRequest, forbidden, notFound, parseWith } from "../http.js";
import type { RouteContext } from "./context.js";
import { requireUser } from "./guards.js";

interface SlugParams {
  slug: string;
}

interface PageQuery {
  page?: string;
  pageSize?: string;
}

interface IdParams {
  id: string;
}

function parseId(value: string): number {
  const id = Number.parseInt(value, 10);
  if (!Number.isFinite(id) || id <= 0) throw badRequest("无效的 id");
  return id;
}

function publicComment(comment: {
  id: number;
  parentId: number | null;
  targetType: CommentTargetType;
  content: string;
  createdAt: string;
  author: CommentItem["author"];
  likeCount: number;
  liked: boolean;
}): CommentItem {
  return {
    id: comment.id,
    parentId: comment.parentId,
    targetType: comment.targetType,
    content: comment.content,
    createdAt: comment.createdAt,
    author: comment.author,
    likeCount: comment.likeCount,
    liked: comment.liked,
    replies: [],
  };
}

function replyParent(
  ctx: RouteContext,
  id: number,
  targetType: CommentTargetType,
  targetId: number,
): number {
  const parent = ctx.store.getCommentById(id);
  if (!parent) throw notFound("要回复的评论不存在");
  if (parent.status !== "approved") throw badRequest("这条评论暂时不能回复");
  if (parent.targetType !== targetType || parent.targetId !== targetId) {
    throw badRequest("评论与目标不匹配");
  }
  // Threads are one level deep: replying to a reply lands under the root comment.
  const rootId = parent.parentId ?? parent.id;
  const root = ctx.store.getCommentById(rootId);
  if (!root) throw notFound("要回复的评论不存在");
  return root.id;
}

async function createComment(
  request: FastifyRequest,
  ctx: RouteContext,
  args: {
    targetType: CommentTargetType;
    targetId: number;
    parentId: number | null;
    content: string;
  },
): Promise<CommentSubmitResult> {
  const user = request.user;
  if (!user) throw forbidden("请先登录");
  const autoApprove = ctx.store.getSettings().commentAutoApprove;
  const status = autoApprove ? "approved" : "pending";
  const created = ctx.store.createComment({
    targetType: args.targetType,
    targetId: args.targetId,
    parentId: args.parentId,
    accountId: user.id,
    authorName: user.displayName,
    content: args.content,
    status,
    ipHash: hashIp(request.ip),
  });
  const full = ctx.store.getCommentById(created.id);
  const result: CommentSubmitResult = {
    id: created.id,
    status: created.status,
    message: autoApprove ? "已发布" : "已提交，审核通过后会出现在这里",
    comment:
      full && autoApprove
        ? publicComment({ ...full, liked: false })
        : full
          ? publicComment({ ...full, liked: false })
          : null,
  };
  return result;
}

export async function registerCommentRoutes(
  app: FastifyInstance,
  ctx: RouteContext,
): Promise<void> {
  app.get<{ Params: SlugParams; Querystring: PageQuery }>(
    "/api/posts/:slug/comments",
    async (request) => {
      const post = ctx.store.getPostBySlug(request.params.slug);
      if (!post || post.status !== "published") throw notFound("文章不存在");
      const page = toPositiveInt(request.query.page, 1, 1, 5000);
      const pageSize = toPositiveInt(request.query.pageSize, 10, 1, 50);
      const result = ctx.store.listComments({
        targetType: "post",
        targetId: post.id,
        page,
        pageSize,
        viewerAccountId: request.user?.id ?? null,
      });
      return { data: result.items, meta: paginationMeta(page, pageSize, result.total) };
    },
  );

  app.post<{ Params: SlugParams }>(
    "/api/posts/:slug/comments",
    { preHandler: requireUser, config: { rateLimit: { max: 8, timeWindow: "1 minute" } } },
    async (request, reply) => {
      const post = ctx.store.getPostBySlug(request.params.slug);
      if (!post || post.status !== "published") throw notFound("文章不存在");
      const input = parseWith(commentInputSchema, request.body);
      if (input.honeypot.trim() !== "") {
        const fake: CommentSubmitResult = {
          id: 0,
          status: "pending",
          message: "已提交",
          comment: null,
        };
        return reply.code(201).send({ data: fake });
      }
      const parentId =
        input.parentId === undefined
          ? null
          : replyParent(ctx, input.parentId, "post", post.id);
      const result = await createComment(request, ctx, {
        targetType: "post",
        targetId: post.id,
        parentId,
        content: input.content,
      });
      return reply.code(201).send({ data: result });
    },
  );

  app.post<{ Params: IdParams }>(
    "/api/comments/:id/reply",
    { preHandler: requireUser, config: { rateLimit: { max: 8, timeWindow: "1 minute" } } },
    async (request, reply) => {
      const id = parseId(request.params.id);
      const target = ctx.store.getCommentById(id);
      if (!target) throw notFound("评论不存在");
      const input = parseWith(commentInputSchema, request.body);
      if (input.honeypot.trim() !== "") {
        return reply.code(201).send({
          data: { id: 0, status: "pending", message: "已提交", comment: null },
        });
      }
      const parentId = replyParent(ctx, id, target.targetType, target.targetId);
      const result = await createComment(request, ctx, {
        targetType: target.targetType,
        targetId: target.targetId,
        parentId,
        content: input.content,
      });
      return reply.code(201).send({ data: result });
    },
  );

  app.post<{ Params: IdParams }>(
    "/api/comments/:id/like",
    { preHandler: requireUser, config: { rateLimit: { max: 30, timeWindow: "1 minute" } } },
    async (request) => {
      const user = request.user!;
      const result = ctx.store.toggleCommentLike(parseId(request.params.id), user.id);
      if (!result) throw notFound("评论不存在");
      return { data: result };
    },
  );

  app.delete<{ Params: IdParams }>(
    "/api/comments/:id",
    { preHandler: requireUser },
    async (request) => {
      const user = request.user!;
      const id = parseId(request.params.id);
      const comment = ctx.store.getCommentById(id);
      if (!comment) throw notFound("评论不存在");
      const isAuthor = comment.author.id === user.id;
      if (!isAuthor && user.role !== "admin") throw forbidden("只能删除自己的评论");
      ctx.store.deleteComment(id);
      return { data: { ok: true } };
    },
  );

  // ── guestbook ─────────────────────────────────────────────────────────
  app.get<{ Querystring: PageQuery }>("/api/guestbook", async (request) => {
    const page = toPositiveInt(request.query.page, 1, 1, 5000);
    const pageSize = toPositiveInt(request.query.pageSize, 10, 1, 50);
    const result = ctx.store.listComments({
      targetType: "guestbook",
      targetId: 0,
      page,
      pageSize,
      viewerAccountId: request.user?.id ?? null,
    });
    return { data: result.items, meta: paginationMeta(page, pageSize, result.total) };
  });

  app.post(
    "/api/guestbook",
    { preHandler: requireUser, config: { rateLimit: { max: 5, timeWindow: "1 minute" } } },
    async (request, reply) => {
      const input = parseWith(commentInputSchema, request.body);
      if (input.honeypot.trim() !== "") {
        return reply.code(201).send({
          data: { id: 0, status: "pending", message: "已提交", comment: null },
        });
      }
      const result = await createComment(request, ctx, {
        targetType: "guestbook",
        targetId: 0,
        parentId: null,
        content: input.content,
      });
      return reply.code(201).send({ data: result });
    },
  );

  const adminReplySchema = z.object({
    content: z.string().trim().min(1, "回复不能为空").max(2000),
  });

  app.post<{ Params: IdParams }>(
    "/api/admin/comments/:id/reply",
    { preHandler: requireUser },
    async (request, reply) => {
      const user = request.user!;
      if (user.role !== "admin") throw forbidden("需要管理员权限");
      const id = parseId(request.params.id);
      const target = ctx.store.getCommentById(id);
      if (!target) throw notFound("评论不存在");
      const body = parseWith(adminReplySchema, request.body);
      const parentId = target.parentId ?? target.id;
      const created = ctx.store.createComment({
        targetType: target.targetType,
        targetId: target.targetId,
        parentId,
        accountId: user.id,
        authorName: user.displayName,
        content: body.content,
        status: "approved",
        ipHash: hashIp(request.ip),
      });
      return reply.code(201).send({ data: { id: created.id } });
    },
  );

  app.get<{ Querystring: PageQuery }>(
    "/api/admin/comments",
    { preHandler: requireUser },
    async (request) => {
      if (request.user?.role !== "admin") throw forbidden("需要管理员权限");
    const page = toPositiveInt(request.query.page, 1, 1, 5000);
    const pageSize = toPositiveInt(request.query.pageSize, 12, 1, 50);
    const query = request.query as PageQuery & { status?: string; targetType?: string };
    const status =
      query.status === "pending" || query.status === "approved" || query.status === "rejected"
        ? query.status
        : "all";
    const targetType =
      query.targetType === "post" || query.targetType === "guestbook"
        ? query.targetType
        : "all";
      const result = ctx.store.listAdminComments({ status, targetType, page, pageSize });
      return { data: result.items, meta: paginationMeta(page, pageSize, result.total) };
    },
  );
}
