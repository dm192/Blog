import {
  commentStatusSchema,
  countWords,
  excerptFromMarkdown,
  paginationMeta,
  postInputSchema,
  postStatusSchema,
  siteSettingsSchema,
  tagInputSchema,
  toPositiveInt,
  uniqueSlug,
  validatePollBlocks,
  type AdminStats,
  type PostDetail,
  type PostInput,
} from "@malsa/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { ApiError, badRequest, notFound, parseWith } from "../http.js";
import type { PostWithContent } from "../store.js";
import { saveUploadedImage } from "../uploads.js";
import type { RouteContext } from "./context.js";
import { requireAdmin } from "./guards.js";

const statusBodySchema = z.object({ status: postStatusSchema });
const commentStatusBodySchema = z.object({ status: commentStatusSchema });

interface IdParams {
  id: string;
}

interface AdminPostsQuery {
  status?: string;
  q?: string;
  page?: string;
  pageSize?: string;
}

interface AdminCommentsQuery {
  status?: string;
  page?: string;
  pageSize?: string;
}

function parseId(value: string): number {
  const id = Number.parseInt(value, 10);
  if (!Number.isFinite(id) || id <= 0) throw badRequest("无效的 id");
  return id;
}

function toDetail(post: PostWithContent): PostDetail {
  return { ...post, liked: false, prev: null, next: null };
}

function parsePostPolls(content: string) {
  const result = validatePollBlocks(content);
  if (result.errors.length > 0) {
    const first = result.errors[0]!;
    throw badRequest(
      `投票配置有误：${first.message}`,
      { content: first.message ?? "投票配置有误" },
    );
  }
  return result.definitions;
}

function pollSyncError(error: unknown): ApiError {
  return new ApiError(
    400,
    "POLL_SYNC_FAILED",
    error instanceof Error ? `投票保存失败：${error.message}` : "投票保存失败",
  );
}

export async function registerAdminRoutes(
  app: FastifyInstance,
  ctx: RouteContext,
): Promise<void> {
  await app.register(
    async (scope) => {
      scope.addHook("preHandler", requireAdmin);

      // ── posts ──────────────────────────────────────────────────────────
      scope.get<{ Querystring: AdminPostsQuery }>("/posts", async (request) => {
        const page = toPositiveInt(request.query.page, 1, 1, 5000);
        const pageSize = toPositiveInt(request.query.pageSize, 12, 1, 50);
        const q = typeof request.query.q === "string" ? request.query.q.trim().slice(0, 120) : "";
        const status =
          request.query.status === "draft" || request.query.status === "published"
            ? request.query.status
            : "all";
        const { items, total } = ctx.store.listPosts({
          page,
          pageSize,
          q: q || undefined,
          status,
          includeDrafts: true,
          sort: "latest",
        });
        return { data: items, meta: paginationMeta(page, pageSize, total) };
      });

      scope.get<{ Params: IdParams }>("/posts/:id", async (request) => {
        const post = ctx.store.getPostById(parseId(request.params.id));
        if (!post) throw notFound("文章不存在");
        return { data: toDetail(post) };
      });

      scope.post("/posts", async (request, reply) => {
        const payload = parseWith(postInputSchema, request.body);
        const slug = uniqueSlug(payload.slug || payload.title, (candidate) =>
          ctx.store.slugTaken(candidate),
        );
        const polls = parsePostPolls(payload.content);
        const input: PostInput = {
          ...payload,
          summary: payload.summary || excerptFromMarkdown(payload.content, 160),
        };
        let id: number;
        try {
          id = ctx.store.createPost({
            input,
            slug,
            wordCount: countWords(payload.content),
            polls,
          });
        } catch (error) {
          throw pollSyncError(error);
        }
        const post = ctx.store.getPostById(id);
        if (!post) throw new ApiError(500, "CREATE_FAILED", "文章创建失败");
        return reply.code(201).send({ data: toDetail(post) });
      });

      scope.put<{ Params: IdParams }>("/posts/:id", async (request) => {
        const id = parseId(request.params.id);
        const existing = ctx.store.getPostById(id);
        if (!existing) throw notFound("文章不存在");
        const payload = parseWith(postInputSchema, request.body);
        const desired = payload.slug.trim();
        const slug = desired
          ? uniqueSlug(desired, (candidate) => ctx.store.slugTaken(candidate, id))
          : existing.slug;
        const polls = parsePostPolls(payload.content);
        const input: PostInput = {
          ...payload,
          summary: payload.summary || excerptFromMarkdown(payload.content, 160),
        };
        try {
          ctx.store.updatePost(id, {
            input,
            slug,
            wordCount: countWords(payload.content),
            polls,
          });
        } catch (error) {
          throw pollSyncError(error);
        }
        const updated = ctx.store.getPostById(id);
        if (!updated) throw notFound("文章不存在");
        return { data: toDetail(updated) };
      });

      scope.post<{ Params: IdParams }>("/posts/:id/status", async (request) => {
        const id = parseId(request.params.id);
        const body = parseWith(statusBodySchema, request.body);
        const post = ctx.store.setPostStatus(id, body.status);
        if (!post) throw notFound("文章不存在");
        return { data: toDetail(post) };
      });

      scope.delete<{ Params: IdParams }>("/posts/:id", async (request) => {
        const removed = ctx.store.deletePost(parseId(request.params.id));
        if (!removed) throw notFound("文章不存在");
        return { data: { ok: true } };
      });

      // ── tags ───────────────────────────────────────────────────────────
      scope.get("/tags", async () => ({ data: ctx.store.listTags({ publicOnly: false }) }));

      scope.post("/tags", async (request, reply) => {
        const payload = parseWith(tagInputSchema, request.body);
        const exists = ctx.store
          .listTags({ publicOnly: false })
          .some((tag) => tag.name === payload.name);
        if (exists) throw new ApiError(409, "TAG_EXISTS", "标签已存在");
        const tag = ctx.store.ensureTag(payload.name);
        return reply.code(201).send({ data: tag });
      });

      scope.put<{ Params: IdParams }>("/tags/:id", async (request) => {
        const id = parseId(request.params.id);
        const existing = ctx.store.getTagById(id);
        if (!existing) throw notFound("标签不存在");
        const payload = parseWith(tagInputSchema, request.body);
        const updated = ctx.store.renameTag(id, payload.name);
        if (!updated) throw new ApiError(409, "TAG_EXISTS", "标签名已被占用");
        return { data: updated };
      });

      scope.delete<{ Params: IdParams }>("/tags/:id", async (request) => {
        const removed = ctx.store.deleteTag(parseId(request.params.id));
        if (!removed) throw notFound("标签不存在");
        return { data: { ok: true } };
      });

      // ── comments (list/reply live in routes/comments.ts) ───────────────
      scope.post<{ Params: IdParams }>("/comments/:id/status", async (request) => {
        const body = parseWith(commentStatusBodySchema, request.body);
        const changed = ctx.store.setCommentStatus(parseId(request.params.id), body.status);
        if (!changed) throw notFound("评论不存在");
        return { data: { ok: true } };
      });

      scope.delete<{ Params: IdParams }>("/comments/:id", async (request) => {
        const removed = ctx.store.deleteComment(parseId(request.params.id));
        if (!removed) throw notFound("评论不存在");
        return { data: { ok: true } };
      });

      // ── stats & settings ───────────────────────────────────────────────
      scope.get("/stats", async () => {
        const stats: AdminStats = ctx.store.getAdminStats();
        return { data: stats };
      });

      scope.get("/settings", async () => ({ data: ctx.store.getSettings() }));

      scope.put("/settings", async (request) => {
        const settings = parseWith(siteSettingsSchema, request.body);
        ctx.store.saveSettings(settings);
        return { data: settings };
      });

      // ── image upload ───────────────────────────────────────────────────
      scope.post("/upload", async (request) => {
        const file = await request.file();
        if (!file) throw badRequest("请选择要上传的图片");
        const buffer = await file.toBuffer();
        const result = await saveUploadedImage({ buffer, uploadDir: ctx.config.uploadDir });
        return { data: result };
      });
    },
    { prefix: "/api/admin" },
  );
}
