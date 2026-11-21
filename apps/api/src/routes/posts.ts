import {
  paginationMeta,
  postSortSchema,
  toPositiveInt,
  type PostDetail,
  type PostSort,
} from "@malsa/shared";
import type { FastifyInstance } from "fastify";
import { notFound } from "../http.js";
import { visitorHashFromRequest, visitorHashForRequest } from "../visitors.js";
import type { RouteContext } from "./context.js";

interface ListQuery {
  page?: string;
  pageSize?: string;
  tag?: string;
  q?: string;
  sort?: string;
  featured?: string;
}

interface SlugParams {
  slug: string;
}

function parseSort(value: unknown): PostSort {
  const parsed = postSortSchema.safeParse(value);
  return parsed.success ? parsed.data : "latest";
}

export async function registerPostRoutes(
  app: FastifyInstance,
  ctx: RouteContext,
): Promise<void> {
  app.get<{ Querystring: ListQuery }>("/api/posts", async (request) => {
    const query = request.query;
    const page = toPositiveInt(query.page, 1, 1, 5000);
    const pageSize = toPositiveInt(query.pageSize, 9, 1, 24);
    const tag = typeof query.tag === "string" ? query.tag.trim().slice(0, 96) : "";
    const q = typeof query.q === "string" ? query.q.trim().slice(0, 120) : "";
    const featured = query.featured === "1" || query.featured === "true";
    const { items, total } = ctx.store.listPosts({
      page,
      pageSize,
      tag: tag || undefined,
      q: q || undefined,
      featured,
      sort: parseSort(query.sort),
    });
    return { data: items, meta: paginationMeta(page, pageSize, total) };
  });

  app.get<{ Params: SlugParams }>("/api/posts/:slug", async (request, reply) => {
    const post = ctx.store.getPostBySlug(request.params.slug);
    if (!post || (post.status !== "published" && request.user?.role !== "admin")) {
      throw notFound("文章不存在");
    }
    const visitorHash =
      visitorHashFromRequest(request) ?? visitorHashForRequest(request, reply, ctx.config);
    const { content, ...summary } = post;
    const neighbors = ctx.store.getNeighbors(post);
    const detail: PostDetail = {
      ...summary,
      content,
      liked: ctx.store.isLiked(post.id, visitorHash),
      prev: neighbors.prev,
      next: neighbors.next,
    };
    return { data: detail };
  });

  app.get<{ Params: SlugParams; Querystring: { limit?: string } }>(
    "/api/posts/:slug/related",
    async (request) => {
      const post = ctx.store.getPostBySlug(request.params.slug);
      if (!post || (post.status !== "published" && request.user?.role !== "admin")) {
      throw notFound("文章不存在");
    }
      const limit = toPositiveInt(request.query.limit, 3, 1, 6);
      return { data: ctx.store.getRelated(post.id, limit) };
    },
  );

  app.post<{ Params: SlugParams }>("/api/posts/:slug/like", async (request, reply) => {
    const post = ctx.store.getPostBySlug(request.params.slug);
    if (!post || post.status !== "published") throw notFound("文章不存在");
    const visitorHash = visitorHashForRequest(request, reply, ctx.config);
    return { data: ctx.store.toggleLike(post.id, visitorHash) };
  });

  app.post<{ Params: SlugParams }>("/api/posts/:slug/view", async (request, reply) => {
    const post = ctx.store.getPostBySlug(request.params.slug);
    if (!post || post.status !== "published") throw notFound("文章不存在");
    const visitorHash = visitorHashForRequest(request, reply, ctx.config);
    return { data: { views: ctx.store.incrementView(post.id, visitorHash) } };
  });
}
