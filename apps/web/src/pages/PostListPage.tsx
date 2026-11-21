import { DEFAULT_SITE_SETTINGS } from "@malsa/shared";
import {
  Button,
  DeyloomIcons,
  Input,
  SegmentedControl,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
} from "@deyloom/react";
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { CinematicLink } from "../cinematic/CinematicLink";
import { EmptyState, ErrorState } from "../components/ui/EmptyState";
import { Pagination } from "../components/ui/Pagination";
import { PostCard } from "../components/ui/PostCard";
import { TagChip } from "../components/ui/TagChip";
import { cn } from "../lib/format";
import { usePosts, useSite, useTags } from "../lib/hooks";
import { usePageMeta } from "../lib/meta";

type ViewMode = "grid" | "list";

function GridSkeleton() {
  return (
    <div className="post-grid" aria-busy="true">
      {[0, 1, 2, 3, 4, 5].map((item) => (
        <div className="post-card post-card--skeleton" key={item}>
          <Skeleton variant="rect" height={190} />
          <div className="post-card__body">
            <Skeleton variant="text" width="36%" height={12} />
            <Skeleton variant="text" lines={2} height={17} />
            <Skeleton variant="text" width="55%" height={12} />
          </div>
        </div>
      ))}
    </div>
  );
}

export default function PostListPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const tagSlug = params.get("tag") ?? "";
  const sort = params.get("sort") ?? "latest";
  const view: ViewMode = params.get("view") === "list" ? "list" : "grid";
  const page = Math.max(1, Number.parseInt(params.get("page") ?? "1", 10) || 1);
  const [searchText, setSearchText] = useState(q);

  const { data: site } = useSite();
  const { data: tags } = useTags();
  const { data: postsPage, isLoading, isFetching, error, refetch } = usePosts({
    page,
    pageSize: 9,
    q: q || undefined,
    tag: tagSlug || undefined,
    sort,
  });

  const settings = site?.settings;
  const tagsList = tags ?? [];
  const activeTag = tagsList.find((tag) => tag.slug === tagSlug);
  const title = q
    ? `搜索「${q}」`
    : tagSlug
      ? `# ${activeTag?.name ?? tagSlug}`
      : "全部文章";
  const description = q
    ? "在标题、摘要和正文里查找你想读的内容。"
    : tagSlug
      ? "这个标签下的所有记录。"
      : "按时间排列的完整文章列表，也可以按标签筛选。";

  usePageMeta({
    title: `${title} · ${settings?.siteTitle ?? DEFAULT_SITE_SETTINGS.siteTitle}`,
    description,
  });

  const applyParams = useCallback(
    (patch: Record<string, string | null>) => {
      const next = new URLSearchParams(params);
      for (const [key, value] of Object.entries(patch)) {
        if (value === null || value === "") next.delete(key);
        else next.set(key, value);
      }
      setParams(next);
    },
    [params, setParams],
  );

  useEffect(() => {
    setSearchText(q);
  }, [q]);

  useEffect(() => {
    const trimmed = searchText.trim();
    if (trimmed === q) return;
    const timer = window.setTimeout(() => {
      applyParams({ q: trimmed || null, page: null });
    }, 320);
    return () => window.clearTimeout(timer);
  }, [searchText, q, applyParams]);

  const posts = postsPage?.data ?? [];
  const meta = postsPage?.meta;
  const hasFilters = Boolean(q || tagSlug || sort !== "latest");

  return (
    <div className="list-page">
      <header className="page-header">
        <span className="kicker">THE ARCHIVE</span>
        <h1 className="page-header__title gradient-text">{title}</h1>
        <p className="page-header__desc">{description}</p>
        <div className="page-header__meta">
          {meta ? (
            <span>
              共 <strong>{meta.total}</strong> 篇
            </span>
          ) : null}
          {isFetching && !isLoading ? <span className="page-header__refreshing">更新中…</span> : null}
        </div>
      </header>

      <div className="filter-bar">
        <div className="filter-bar__search">
          <Input
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            placeholder="搜索标题、摘要或正文…"
            startIcon={<DeyloomIcons.SearchIcon />}
            aria-label="搜索文章"
            size="md"
          />
          {searchText ? (
            <button
              type="button"
              className="filter-bar__clear"
              onClick={() => setSearchText("")}
              aria-label="清空搜索"
            >
              <DeyloomIcons.XIcon />
            </button>
          ) : null}
        </div>

        <div className="filter-bar__right">
          <Select
            value={sort}
            onValueChange={(value) => applyParams({ sort: value === "latest" ? null : value, page: null })}
          >
            <SelectTrigger size="md" aria-label="排序方式">
              <SelectValue placeholder="排序" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="latest">最新发布</SelectItem>
              <SelectItem value="popular">最多阅读</SelectItem>
              <SelectItem value="oldest">最早发布</SelectItem>
            </SelectContent>
          </Select>
          <SegmentedControl
            aria-label="布局方式"
            size="sm"
            items={[
              { value: "grid", label: "网格" },
              { value: "list", label: "列表" },
            ]}
            value={view}
            onValueChange={(value) => applyParams({ view: value === "grid" ? null : value })}
          />
        </div>
      </div>

      <div className="filter-tags" role="group" aria-label="按标签筛选">
        <button
          type="button"
          className={cn("filter-tag", !tagSlug && "is-active")}
          onClick={() => applyParams({ tag: null, page: null })}
        >
          全部
        </button>
        {tagsList.map((tag) => (
          <button
            key={tag.id}
            type="button"
            className={cn("filter-tag", tag.slug === tagSlug && "is-active")}
            onClick={() =>
              applyParams({ tag: tag.slug === tagSlug ? null : tag.slug, page: null })
            }
          >
            {tag.name}
            <span className="filter-tag__count">{tag.count}</span>
          </button>
        ))}
      </div>

      {error ? (
        <ErrorState
          title="文章列表没有加载成功"
          message={error instanceof Error ? error.message : "请稍后再试。"}
          action={<Button onClick={() => void refetch()}>重新加载</Button>}
        />
      ) : isLoading ? (
        <GridSkeleton />
      ) : posts.length === 0 ? (
        <EmptyState
          title="没有找到对应的文章"
          description="换一个关键词，或者清空筛选条件再看看。"
          action={
            hasFilters ? (
              <Button variant="soft" onClick={() => applyParams({ q: null, tag: null, sort: null, page: null })}>
                清空筛选
              </Button>
            ) : (
              <Button variant="soft" asChild>
                <CinematicLink to="/">回到首页</CinematicLink>
              </Button>
            )
          }
        />
      ) : view === "list" ? (
        <div className="post-list">
          {posts.map((post) => (
            <PostCard key={post.id} post={post} variant="row" />
          ))}
        </div>
      ) : (
        <div className="post-grid">
          {posts.map((post) => (
            <PostCard key={post.id} post={post} />
          ))}
        </div>
      )}

      {meta ? <Pagination page={meta.page} totalPages={meta.totalPages} className="list-page__pagination" /> : null}

      <div className="list-page__foot">
        <span className="list-page__foot-line" aria-hidden />
        <p>
          找不到想看的？去 <CinematicLink to="/archive">时间归档</CinematicLink> 或{" "}
          <CinematicLink to="/tags">标签索引</CinematicLink> 逛逛。
        </p>
      </div>

      <div className="list-page__tags">
        {tagsList.slice(0, 6).map((tag) => (
          <TagChip key={tag.id} name={tag.name} slug={tag.slug} count={tag.count} size="sm" />
        ))}
      </div>
    </div>
  );
}
