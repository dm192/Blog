import { DEFAULT_SITE_SETTINGS } from "@malsa/shared";
import {
  Avatar,
  AvatarFallback,
  Button,
  DeyloomIcons,
  Skeleton,
} from "@deyloom/react";
import { useQueryClient } from "@tanstack/react-query";
import type { PostDetail } from "@malsa/shared";
import { useEffect, useRef } from "react";
import { useParams } from "react-router-dom";
import { CinematicLink, useCinematicNavigation } from "../cinematic/CinematicLink";
import { useMotionPreference } from "../cinematic/motion-preference";
import { useArticleScene } from "../cinematic/useArticleScene";
import { CommentsSection } from "../components/post/CommentsSection";
import { LikeButton } from "../components/post/LikeButton";
import { Markdown } from "../components/post/Markdown";
import { ReadingProgress } from "../components/post/ReadingProgress";
import { SharePopover } from "../components/post/SharePopover";
import { MobileToc, Toc, useToc } from "../components/post/Toc";
import { EmptyState, ErrorState } from "../components/ui/EmptyState";
import { PageLoader } from "../components/ui/PageLoader";
import { PostCard } from "../components/ui/PostCard";
import { PostCover } from "../components/ui/PostCover";
import { TagChip } from "../components/ui/TagChip";
import { api, ApiError } from "../lib/api";
import { formatDate, formatNumber, readingLabel } from "../lib/format";
import { qk, usePost, useRelatedPosts, useSite } from "../lib/hooks";
import { usePageMeta } from "../lib/meta";
import NotFoundPage from "./NotFoundPage";

function ArticleSkeleton() {
  return (
    <div className="article-skeleton" aria-busy="true">
      <Skeleton variant="text" width="18%" height={14} />
      <Skeleton variant="text" width="72%" height={44} />
      <Skeleton variant="text" width="52%" height={20} />
      <div className="article-skeleton__meta">
        <Skeleton variant="circle" width={36} height={36} />
        <Skeleton variant="text" width={180} height={14} />
      </div>
      <Skeleton variant="rect" height={380} />
    </div>
  );
}

export default function PostDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const queryClient = useQueryClient();
  const { data, isLoading, error, refetch } = usePost(slug);
  const { data: site } = useSite();
  const { data: related } = useRelatedPosts(slug);
  const articleRef = useRef<HTMLDivElement>(null);
  const trackedSlug = useRef<string | null>(null);
  const { enabled: cinematicTransitions } = useCinematicNavigation();
  const { reduceMotion } = useMotionPreference();
  const post = data?.data;
  const settings = site?.settings;
  const authorName = settings?.authorName ?? DEFAULT_SITE_SETTINGS.authorName;
  const contentKey = post ? `${post.id}-${post.updatedAt}` : "";
  const { headings, activeId } = useToc(articleRef, contentKey);
  useArticleScene(articleRef, contentKey, !reduceMotion);

  usePageMeta({
    title: post ? `${post.title} · ${settings?.siteTitle ?? DEFAULT_SITE_SETTINGS.siteTitle}` : "文章",
    description: post?.summary,
    image: post?.coverUrl || undefined,
  });

  useEffect(() => {
    if (!post || trackedSlug.current === post.slug) return;
    trackedSlug.current = post.slug;
    api
      .view(post.slug)
      .then(({ data: result }) => {
        queryClient.setQueryData<PostDetail | undefined>(qk.post(post.slug), (previous) =>
          previous ? { ...previous, views: result.views } : previous,
        );
      })
      .catch(() => {
        /* view counting is best-effort */
      });
  }, [post, queryClient]);

  if (isLoading) return <ArticleSkeleton />;
  if (error) {
    if (error instanceof ApiError && error.status === 404) return <NotFoundPage />;
    return (
      <ErrorState
        title="这篇文章暂时打不开"
        message={error instanceof Error ? error.message : "请稍后再试。"}
        action={<Button onClick={() => void refetch()}>重新加载</Button>}
      />
    );
  }
  if (!post) return <PageLoader />;

  return (
    <article className="article">
      <ReadingProgress />
      {post.status === "draft" ? (
        <div className="draft-banner">
          草稿预览 · 仅登录后可见 ·{" "}
          <CinematicLink to={`/admin/posts/${post.id}/edit`} viewTransition={false}>
            继续编辑
          </CinematicLink>
        </div>
      ) : null}

      <header className="article__hero">
        <div className="article__hero-copy">
          <div className="article__eyebrow">
            <CinematicLink to="/posts" className="text-link">
              文章
            </CinematicLink>
            <span className="article__eyebrow-sep" aria-hidden>
              /
            </span>
            {post.tags.map((tag) => (
              <TagChip key={tag.id} name={tag.name} slug={tag.slug} size="sm" />
            ))}
          </div>
          <h1 className="article__title">{post.title}</h1>
          <p className="article__summary">{post.summary}</p>
          <div className="article__meta">
            <Avatar size="sm">
              <AvatarFallback name={authorName} />
            </Avatar>
            <span className="article__author">{authorName}</span>
            <span className="article__meta-sep" aria-hidden />
            <span>{formatDate(post.publishedAt ?? post.createdAt)}</span>
            <span className="article__meta-sep" aria-hidden />
            <span>{readingLabel(post.readingMinutes)}</span>
            <span className="article__meta-sep" aria-hidden />
            <span>{formatNumber(post.views)} 次阅读</span>
            <span className="article__meta-sep" aria-hidden />
            <span>{post.commentCount} 条留言</span>
          </div>
        </div>
        <div className="article__cover-wrap">
          <PostCover
            tone={post.coverTone}
            imageUrl={post.coverUrl || undefined}
            variant="hero"
            className="article__cover"
            transitionName={cinematicTransitions ? `post-cover-${post.id}` : undefined}
          />
        </div>
      </header>

      <div className="article__layout">
        <aside className="article__aside">
          <div className="article__aside-sticky">
            <Toc headings={headings} activeId={activeId} />
            <div className="article__aside-actions">
              <LikeButton post={post} />
              <SharePopover title={post.title} slug={post.slug} />
            </div>
            <span className="article__aside-note">— 慢慢读，不着急 —</span>
          </div>
        </aside>

        <div className="article__main">
          <MobileToc headings={headings} />
          <div ref={articleRef} className="article__prose">
            <Markdown content={post.content} />
          </div>

          <div className="article__tags">
            <span className="article__tags-label">标签</span>
            {post.tags.map((tag) => (
              <TagChip key={tag.id} name={tag.name} slug={tag.slug} count={undefined} />
            ))}
          </div>

          <div className="article__actions-mobile">
            <LikeButton post={post} />
            <SharePopover title={post.title} slug={post.slug} />
          </div>

          <div className="article__end" aria-hidden>
            <span className="article__end-line" />
            <span className="article__end-mark">✳</span>
            <span className="article__end-line" />
          </div>

          <section className="author-card">
            <Avatar size="lg">
              <AvatarFallback name={authorName} />
            </Avatar>
            <div className="author-card__body">
              <span className="kicker">WRITTEN BY</span>
              <h2 className="author-card__name">{authorName}</h2>
              <p className="author-card__bio">{settings?.authorBio}</p>
              <div className="author-card__links">
                <CinematicLink to="/about" className="text-link">
                  关于我 <DeyloomIcons.ArrowRightIcon />
                </CinematicLink>
                {settings?.githubUrl ? (
                  <a className="text-link" href={settings.githubUrl} target="_blank" rel="noreferrer">
                    GitHub <DeyloomIcons.ArrowRightIcon />
                  </a>
                ) : null}
              </div>
            </div>
          </section>

          <nav className="article__pager" aria-label="上下篇">
            {post.prev ? (
              <CinematicLink
                className="article__pager-card"
                to={`/posts/${encodeURIComponent(post.prev.slug)}`}
              >
                <span className="article__pager-kicker">← 上一篇</span>
                <span className="article__pager-title">{post.prev.title}</span>
              </CinematicLink>
            ) : (
              <span className="article__pager-card is-empty">
                <span className="article__pager-kicker">← 上一篇</span>
                <span className="article__pager-title">已经是第一篇了</span>
              </span>
            )}
            {post.next ? (
              <CinematicLink
                className="article__pager-card article__pager-card--next"
                to={`/posts/${encodeURIComponent(post.next.slug)}`}
              >
                <span className="article__pager-kicker">下一篇 →</span>
                <span className="article__pager-title">{post.next.title}</span>
              </CinematicLink>
            ) : (
              <span className="article__pager-card article__pager-card--next is-empty">
                <span className="article__pager-kicker">下一篇 →</span>
                <span className="article__pager-title">暂时写到这里</span>
              </span>
            )}
          </nav>

          {related && related.length > 0 ? (
            <section className="related">
              <div className="related__head">
                <h2 className="related__title">你也许还想读</h2>
                <CinematicLink to="/posts" className="text-link">
                  全部文章 <DeyloomIcons.ArrowRightIcon />
                </CinematicLink>
              </div>
              <div className="related__grid">
                {related.slice(0, 3).map((item) => (
                  <PostCard key={item.id} post={item} />
                ))}
              </div>
            </section>
          ) : null}

          <CommentsSection slug={post.slug} initialCount={post.commentCount} />
        </div>
      </div>
    </article>
  );
}
