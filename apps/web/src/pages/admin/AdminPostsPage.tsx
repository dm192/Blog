import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
  Badge,
  Button,
  Checkbox,
  DeyloomIcons,
  IconButton,
  Input,
  SegmentedControl,
  Skeleton,
  toast,
} from "@deyloom/react";
import type { PostStatus, PostSummary } from "@malsa/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AdminPageHeader } from "../../components/admin/AdminPageHeader";
import { AdminQueryError } from "../../components/admin/AdminQueryError";
import { EmptyState } from "../../components/ui/EmptyState";
import { PostCover } from "../../components/ui/PostCover";
import { api, ApiError } from "../../lib/api";
import { formatDate } from "../../lib/format";
import {
  qk,
  useAdminPosts,
  useDeletePost,
  useSetPostStatus,
} from "../../lib/hooks";
import { usePageMeta } from "../../lib/meta";

function DeletePostButton({ post, onDeleted }: { post: PostSummary; onDeleted: () => void }) {
  const remove = useDeletePost();
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="ghost" tone="danger" size="sm">
          删除
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogTitle>删除《{post.title}》？</AlertDialogTitle>
        <AlertDialogDescription>
          文章、评论、点赞与投票数据都会一起删除，此操作无法撤销。
        </AlertDialogDescription>
        <AlertDialogCancel>取消</AlertDialogCancel>
        <AlertDialogAction
          onClick={() => {
            remove.mutate(post.id, {
              onSuccess: () => {
                toast({ title: "文章已删除", variant: "success" });
                onDeleted();
              },
              onError: (error) => {
                toast({
                  title: "删除失败",
                  description: error instanceof Error ? error.message : "请稍后重试",
                  variant: "danger",
                });
              },
            });
          }}
        >
          确认删除
        </AlertDialogAction>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function statusTone(status: PostStatus): "success" | "warning" {
  return status === "published" ? "success" : "warning";
}

type StatusFilter = PostStatus | "all";
type BulkAction = "publish" | "unpublish" | "delete";

function readStatus(value: string | null): StatusFilter {
  return value === "published" || value === "draft" ? value : "all";
}

function readPage(value: string | null): number {
  const parsed = Number.parseInt(value ?? "1", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

export default function AdminPostsPage() {
  usePageMeta({ title: "文章管理 · 控制台" });
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const status = readStatus(params.get("status"));
  const q = params.get("q") ?? "";
  const page = readPage(params.get("page"));
  const [searchText, setSearchText] = useState(q);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [busyId, setBusyId] = useState<number | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkConfirm, setBulkConfirm] = useState<BulkAction | null>(null);
  const setStatusMutation = useSetPostStatus();

  useEffect(() => {
    setSearchText(q);
  }, [q]);

  useEffect(() => {
    setSelected(new Set());
  }, [page, q, status]);

  const patchParams = (patch: Record<string, string | null>, replace = false) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(patch)) {
      if (value === null || value === "") next.delete(key);
      else next.set(key, value);
    }
    setParams(next, { replace });
  };

  useEffect(() => {
    const trimmed = searchText.trim();
    if (trimmed === q) return;
    const timer = window.setTimeout(() => {
      patchParams({ q: trimmed || null, page: null }, true);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchText, q]);

  const { data, isLoading, error, refetch } = useAdminPosts({
    status,
    q: q || undefined,
    page,
    pageSize: 10,
  });
  const posts = data?.data ?? [];
  const meta = data?.meta;
  const allSelected = posts.length > 0 && posts.every((post) => selected.has(post.id));
  const someSelected = posts.some((post) => selected.has(post.id));

  const invalidateLists = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "posts"] });
    void queryClient.invalidateQueries({ queryKey: ["posts"] });
    void queryClient.invalidateQueries({ queryKey: ["post"] });
    void queryClient.invalidateQueries({ queryKey: qk.adminStats });
    void queryClient.invalidateQueries({ queryKey: qk.tags });
    void queryClient.invalidateQueries({ queryKey: ["archive"] });
    void queryClient.invalidateQueries({ queryKey: qk.site });
  };

  const toggleStatus = (post: PostSummary) => {
    const next: PostStatus = post.status === "published" ? "draft" : "published";
    setBusyId(post.id);
    setStatusMutation.mutate(
      { id: post.id, status: next },
      {
        onSuccess: () => {
          toast({
            title: next === "published" ? "文章已发布" : "文章已转为草稿",
            variant: "success",
          });
        },
        onError: (mutationError) => {
          toast({
            title: "操作失败",
            description: mutationError instanceof ApiError ? mutationError.message : "请稍后重试",
            variant: "danger",
          });
        },
        onSettled: () => setBusyId(null),
      },
    );
  };

  const toggleSelect = (id: number) => {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const runBulk = async (action: BulkAction) => {
    const ids = [...selected];
    if (ids.length === 0) return;
    setBulkConfirm(null);
    setBulkBusy(true);
    try {
      const results = await Promise.allSettled(
        ids.map((id) => {
          if (action === "delete") return api.admin.deletePost(id);
          return api.admin.setPostStatus(id, action === "publish" ? "published" : "draft");
        }),
      );
      const success = results.filter((result) => result.status === "fulfilled").length;
      const failed = results.length - success;
      toast({
        title:
          action === "delete"
            ? `已删除 ${success} 篇文章`
            : action === "publish"
              ? `已发布 ${success} 篇文章`
              : `已下架 ${success} 篇文章`,
        description: failed > 0 ? `${failed} 篇操作失败，请刷新后重试。` : undefined,
        variant: failed > 0 ? "danger" : "success",
      });
      setSelected(new Set());
      invalidateLists();
      await refetch();
    } finally {
      setBulkBusy(false);
    }
  };

  const clearFilters = () => {
    setSearchText("");
    patchParams({ q: null, status: null, page: null });
  };

  return (
    <div className="admin-page">
      <AdminPageHeader
        kicker="POSTS"
        title="文章管理"
        description="写作、发布与整理。草稿只有你能看见。"
        actions={undefined}
      />

      <div className="admin-toolbar">
        <Input
          value={searchText}
          onChange={(event) => setSearchText(event.target.value)}
          placeholder="搜索标题、摘要或正文…"
          startIcon={<DeyloomIcons.SearchIcon />}
          aria-label="搜索文章"
        />
        {searchText ? (
          <IconButton
            label="清空搜索"
            variant="ghost"
            size="sm"
            onClick={() => setSearchText("")}
          >
            <DeyloomIcons.XIcon />
          </IconButton>
        ) : null}
        <SegmentedControl
          size="md"
          aria-label="按状态筛选"
          items={[
            { value: "all", label: "全部" },
            { value: "published", label: "已发布" },
            { value: "draft", label: "草稿" },
          ]}
          value={status}
          onValueChange={(value) =>
            patchParams({ status: value === "all" ? null : value, page: null })
          }
        />
        <span className="admin-toolbar__meta">
          共 {meta?.total ?? 0} 篇{selected.size > 0 ? ` · 已选 ${selected.size} 篇` : ""}
        </span>
      </div>

      {selected.size > 0 ? (
        <div className="admin-bulk-bar" role="region" aria-label="批量操作">
          <span className="admin-bulk-bar__count">已选择 {selected.size} 篇</span>
          <div className="admin-bulk-bar__actions">
            <Button
              variant="outline"
              size="sm"
              disabled={bulkBusy}
              onClick={() => void runBulk("publish")}
            >
              批量发布
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={bulkBusy}
              onClick={() => void runBulk("unpublish")}
            >
              批量下架
            </Button>
            <Button
              variant="ghost"
              tone="danger"
              size="sm"
              disabled={bulkBusy}
              onClick={() => setBulkConfirm("delete")}
            >
              批量删除
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
              取消选择
            </Button>
          </div>
        </div>
      ) : null}

      <div className="admin-table">
        <div className="admin-table__head admin-posts-grid">
          <Checkbox
            size="sm"
            aria-label="全选当前页"
            checked={allSelected}
            indeterminate={someSelected && !allSelected}
            onCheckedChange={() =>
              setSelected(
                allSelected ? new Set() : new Set(posts.map((post) => post.id)),
              )
            }
          />
          <span>文章</span>
          <span>状态</span>
          <span>发布时间</span>
          <span className="admin-table__actions-head">操作</span>
        </div>

        {error ? (
          <AdminQueryError
            title="文章列表没有加载成功"
            message={error instanceof Error ? error.message : undefined}
            onRetry={() => void refetch()}
          />
        ) : isLoading ? (
          <div className="admin-table__loading">
            {[0, 1, 2, 3].map((item) => (
              <div className="admin-table__row admin-posts-grid" key={item}>
                <Skeleton variant="circle" width={18} height={18} />
                <div className="admin-post-cell">
                  <Skeleton variant="rect" width={54} height={42} />
                  <div className="admin-post-cell__text">
                    <Skeleton variant="text" width="55%" height={16} />
                    <Skeleton variant="text" width="32%" height={11} />
                  </div>
                </div>
                <Skeleton variant="text" width={52} height={20} />
                <Skeleton variant="text" width={70} height={12} />
                <Skeleton variant="text" width={120} height={28} />
              </div>
            ))}
          </div>
        ) : posts.length === 0 ? (
          <EmptyState
            title={q || status !== "all" ? "没有匹配的文章" : "还没有文章"}
            description={
              q || status !== "all"
                ? "换个关键词或清空筛选再看看。"
                : "写下第一篇，小窝就开始生长了。"
            }
            action={
              q || status !== "all" ? (
                <Button variant="soft" onClick={clearFilters}>
                  清空筛选
                </Button>
              ) : (
                <Button asChild variant="soft">
                  <Link to="/admin/posts/new">新建文章</Link>
                </Button>
              )
            }
          />
        ) : (
          <ul className="admin-table__body">
            {posts.map((post) => (
              <li className="admin-table__row admin-posts-grid" key={post.id}>
                <Checkbox
                  size="sm"
                  aria-label={`选择《${post.title}》`}
                  checked={selected.has(post.id)}
                  onCheckedChange={() => toggleSelect(post.id)}
                />
                <div className="admin-post-cell">
                  <PostCover
                    tone={post.coverTone}
                    imageUrl={post.coverUrl || undefined}
                    variant="thumb"
                    className="admin-post-cell__cover"
                  />
                  <div className="admin-post-cell__text">
                    <Link to={`/admin/posts/${post.id}/edit`} className="admin-post-cell__title">
                      {post.title}
                      {post.featured ? <span className="admin-post-cell__pin">置顶</span> : null}
                    </Link>
                    <span className="admin-post-cell__meta">
                      {post.tags.length > 0 ? `#${post.tags.map((tag) => tag.name).join(" #")} · ` : ""}
                      {post.readingMinutes} 分钟 · {post.views} 阅读
                    </span>
                  </div>
                </div>
                <Badge variant="soft" tone={statusTone(post.status)} size="sm">
                  {post.status === "published" ? "已发布" : "草稿"}
                </Badge>
                <span className="admin-table__date">
                  {post.publishedAt ? formatDate(post.publishedAt) : "—"}
                </span>
                <div className="admin-table__actions">
                  {post.status === "published" ? (
                    <Button asChild variant="ghost" size="sm">
                      <a href={`/posts/${encodeURIComponent(post.slug)}`} target="_blank" rel="noreferrer">
                        查看
                      </a>
                    </Button>
                  ) : null}
                  <Button asChild variant="outline" size="sm">
                    <Link to={`/admin/posts/${post.id}/edit`}>编辑</Link>
                  </Button>
                  <Button
                    variant="soft"
                    size="sm"
                    loading={busyId === post.id}
                    onClick={() => toggleStatus(post)}
                  >
                    {post.status === "published" ? "下架" : "发布"}
                  </Button>
                  <DeletePostButton post={post} onDeleted={invalidateLists} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <AlertDialog
        open={bulkConfirm !== null}
        onOpenChange={(open) => {
          if (!open) setBulkConfirm(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogTitle>批量删除 {selected.size} 篇文章？</AlertDialogTitle>
          <AlertDialogDescription>
            文章、评论、点赞与投票数据都会一起删除，此操作无法撤销。
          </AlertDialogDescription>
          <AlertDialogCancel>取消</AlertDialogCancel>
          <AlertDialogAction onClick={() => void runBulk("delete")}>
            确认批量删除
          </AlertDialogAction>
        </AlertDialogContent>
      </AlertDialog>

      {meta && meta.totalPages > 1 ? (
        <div className="admin-pager">
          <IconButton
            label="上一页"
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => patchParams({ page: page <= 2 ? null : String(page - 1) })}
          >
            <span className="pagination__chev pagination__chev--prev">
              <DeyloomIcons.ChevronRightIcon />
            </span>
          </IconButton>
          <span>
            第 {meta.page} / {meta.totalPages} 页
          </span>
          <IconButton
            label="下一页"
            variant="outline"
            size="sm"
            disabled={page >= meta.totalPages}
            onClick={() => patchParams({ page: String(page + 1) })}
          >
            <span className="pagination__chev">
              <DeyloomIcons.ChevronRightIcon />
            </span>
          </IconButton>
        </div>
      ) : null}
    </div>
  );
}
