import { escapeXml } from "@malsa/shared";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { RouteContext } from "./context.js";

function siteBase(request: FastifyRequest, ctx: RouteContext): string {
  const configured = ctx.store.getSettings().siteUrl || ctx.config.siteUrl;
  if (configured) return configured.replace(/\/$/, "");
  return `${request.protocol}://${request.headers.host ?? "127.0.0.1"}`;
}

function postUrl(base: string, slug: string): string {
  return `${base}/posts/${encodeURIComponent(slug)}`;
}

export async function registerFeedRoutes(
  app: FastifyInstance,
  ctx: RouteContext,
): Promise<void> {
  app.get("/rss.xml", async (request, reply) => {
    const settings = ctx.store.getSettings();
    const base = siteBase(request, ctx);
    const posts = ctx.store.listPosts({ page: 1, pageSize: 20, sort: "latest" }).items;
    const lastBuild = posts
      .map((post) => post.publishedAt ?? post.createdAt)
      .sort()
      .at(-1);

    const items = posts
      .map((post) => {
        const url = postUrl(base, post.slug);
        const categories = post.tags
          .map((tag) => `      <category>${escapeXml(tag.name)}</category>`)
          .join("\n");
        return [
          "    <item>",
          `      <title>${escapeXml(post.title)}</title>`,
          `      <link>${escapeXml(url)}</link>`,
          `      <guid isPermaLink="true">${escapeXml(url)}</guid>`,
          `      <pubDate>${new Date(post.publishedAt ?? post.createdAt).toUTCString()}</pubDate>`,
          `      <description>${escapeXml(post.summary)}</description>`,
          categories,
          "    </item>",
        ]
          .filter(Boolean)
          .join("\n");
      })
      .join("\n");

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(settings.siteTitle)}</title>
    <link>${escapeXml(base)}</link>
    <description>${escapeXml(settings.siteDescription || settings.siteTagline)}</description>
    <language>zh-CN</language>
    <lastBuildDate>${new Date(lastBuild ?? new Date().toISOString()).toUTCString()}</lastBuildDate>
    <generator>Malsa の 小窝</generator>
    <atom:link href="${escapeXml(`${base}/rss.xml`)}" rel="self" type="application/rss+xml" />
${items}
  </channel>
</rss>
`;
    return reply
      .type("application/rss+xml; charset=utf-8")
      .header("cache-control", "public, max-age=300")
      .send(xml);
  });

  app.get("/sitemap.xml", async (request, reply) => {
    const base = siteBase(request, ctx);
    const posts = ctx.store.getSitemapPosts();
    const urls = [
      { loc: `${base}/`, changefreq: "daily", priority: "1.0", lastmod: undefined },
      { loc: `${base}/posts`, changefreq: "daily", priority: "0.9", lastmod: undefined },
      { loc: `${base}/archive`, changefreq: "weekly", priority: "0.6", lastmod: undefined },
      { loc: `${base}/tags`, changefreq: "weekly", priority: "0.5", lastmod: undefined },
      { loc: `${base}/about`, changefreq: "monthly", priority: "0.5", lastmod: undefined },
      ...posts.map((post) => ({
        loc: postUrl(base, post.slug),
        changefreq: "monthly",
        priority: "0.8",
        lastmod: post.updatedAt,
      })),
    ];
    const entries = urls
      .map(
        (entry) => `  <url>
    <loc>${escapeXml(entry.loc)}</loc>
    <changefreq>${entry.changefreq}</changefreq>
    <priority>${entry.priority}</priority>${entry.lastmod ? `\n    <lastmod>${new Date(entry.lastmod).toISOString()}</lastmod>` : ""}
  </url>`,
      )
      .join("\n");
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries}
</urlset>
`;
    return reply
      .type("application/xml; charset=utf-8")
      .header("cache-control", "public, max-age=300")
      .send(xml);
  });

  app.get("/robots.txt", async (request, reply) => {
    const base = siteBase(request, ctx);
    return reply
      .type("text/plain; charset=utf-8")
      .header("cache-control", "public, max-age=3600")
      .send(`User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/admin\n\nSitemap: ${base}/sitemap.xml\n`);
  });
}
