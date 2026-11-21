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
  IconButton,
  Input,
  SegmentedControl,
  Skeleton,
  toast,
} from "@deyloom/react";
import { DeyloomIcons } from "@deyloom/react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { PostCover } from "../../components/ui/PostCover";
import { EmptyState } from "../../components/ui/EmptyState";
import { ApiError } from "../../lib/api";
import { formatDate } from "../../lib/format";
import { useAdminPosts, useDeletePost, useSetPostStatus } from "../../lib/hooks";
import { usePageMeta } from "../../lib/meta";
import type { PostStatus, PostSummary } from "@malsa/shared";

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
          文章、评论与点赞都会一起删除，此操作无法撤销。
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

function statusTone(status: PostStatus): "success" | "warning" | "neutral" {
  return status === "published" ? "success" : "warning";
}

export default function AdminPostsPage() {
  usePageMeta({ title: "文章管理 · 控制台" });
  const [status, setStatus] = useState<PostStatus | "all">("all");
  const [searchText, setSearchText] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const setStatusMutation = useSetPostStatus();

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQ(searchText.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchText]);

  const { data, isLoading } = useAdminPosts({ status, q: q || undefined, page, pageSize: 10 });
  const posts = data?.data ?? [];
  const meta = data?.meta;

  const toggleStatus = (post: PostSummary) => {
    const next: PostStatus = post.status === "published" ? "draft" : "published";
    setStatusMutation.mutate(
      { id: post.id, status: next },
      {
        onSuccess: () => {
          toast({
            title: next === "published" ? "文章已发布" : "文章已转为草稿",
            variant: "success",
          });
        },
        onError: (error) => {
          toast({
            title: "操作失败",
            description: error instanceof ApiError ? error.message : "请稍后重试",
            variant: "danger",
          });
        },
      },
    );
  };

  return (
    <div className="admin-page">
      <header className="admin-page__head">
        <div>
          <span className="kicker">POSTS</span>
          <h1 className="admin-page__title">文章管理</h1>
          <p className="admin-page__desc">写作、发布与整理。草稿只有你能看见。</p>
        </div>
        <Button asChild variant="solid" startIcon={<DeyloomIcons.PlusIcon />}>
          <Link to="/admin/posts/new">新建文章</Link>
        </Button>
      </header>

      <div className="admin-toolbar">
        <Input
          value={searchText}
          onChange={(event) => setSearchText(event.target.value)}
          placeholder="搜索标题…"
          startIcon={<DeyloomIcons.SearchIcon />}
          aria-label="搜索文章"
        />
        <SegmentedControl
          aria-label="按状态筛选"
          items={[
            { value: "all", label: "全部" },
            { value: "published", label: "已发布" },
            { value: "draft", label: "草稿" },
          ]}
          value={status}
          onValueChange={(value) => {
            setStatus(value as PostStatus | "all");
            setPage(1);
          }}
        />
        <span className="admin-toolbar__meta">共 {meta?.total ?? 0} 篇</span>
      </div>

      <div className="admin-table">
        <div className="admin-table__head">
          <span>文章</span>
          <span>状态</span>
          <span>发布时间</span>
          <span className="admin-table__actions-head">操作</span>
        </div>
        {isLoading ? (
          <div className="admin-table__loading" aria-busy="true">
            {[0, 1, 2, 3, 4].map((item) => (
              <div className="admin-table__row" key={item}>
                <Skeleton variant="text" width="72%" height={18} />
                <Skeleton variant="text" width={56} height={18} />
                <Skeleton variant="text" width={90} height={18} />
                <Skeleton variant="text" width={140} height={18} />
              </div>
            ))}
          </div>
        ) : posts.length === 0 ? (
          <EmptyState
            title="还没有符合条件的文章"
            description="换一个筛选条件，或者写下第一篇。"
            action={
              <Button asChild variant="soft">
                <Link to="/admin/posts/new">新建文章</Link>
              </Button>
            }
          />
        ) : (
          <ul className="admin-table__body">
            {posts.map((post) => (
              <li className="admin-table__row" key={post.id}>
                <div className="admin-post-cell">
                  <PostCover
                    tone={post.coverTone}
                    imageUrl={post.coverUrl || undefined}
                    variant="thumb"
                    className="admin-post-cell__cover"
                  />
                  <div className="admin-post-cell__text">
                    <Link to={`/admin/posts/${post.id}/edit`} className="admin-post-cell__title">
                      {post.featured ? <span className="admin-post-cell__pin">✳</span> : null}
                      {post.title}
                    </Link>
                    <span className="admin-post-cell__meta">
                      {post.tags.length > 0 ? post.tags.map((tag) => `#${tag.name}`).join(" ") : "未分类"} ·{" "}
                      {post.readingMinutes} 分钟 · {post.views} 阅读
                    </span>
                  </div>
                </div>
                <div>
                  <Badge variant="soft" tone={statusTone(post.status)} size="sm">
                    {post.status === "published" ? "已发布" : "草稿"}
                  </Badge>
                </div>
                <div className="admin-table__date">
                  {post.publishedAt ? formatDate(post.publishedAt, "short") : "—"}
                </div>
                <div className="admin-table__actions">
                  <Button asChild variant="outline" size="sm">
                    <Link to={`/admin/posts/${post.id}/edit`}>编辑</Link>
                  </Button>
                  <Button
                    variant="soft"
                    size="sm"
                    loading={setStatusMutation.isPending}
                    onClick={() => toggleStatus(post)}
                  >
                    {post.status === "published" ? "下架" : "发布"}
                  </Button>
                  <DeletePostButton post={post} onDeleted={() => undefined} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {meta && meta.totalPages > 1 ? (
        <div className="admin-pager">
          <IconButton
            label="上一页"
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage((current) => Math.max(1, current - 1))}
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
            onClick={() => setPage((current) => Math.min(meta.totalPages, current + 1))}
          >
            <DeyloomIcons.ChevronRightIcon />
          </IconButton>
        </div>
      ) : null}
    </div>
  );
}
