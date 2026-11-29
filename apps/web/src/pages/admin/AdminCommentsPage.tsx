import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
  Avatar,
  AvatarFallback,
  AvatarImage,
  Badge,
  Button,
  Checkbox,
  DeyloomIcons,
  IconButton,
  SegmentedControl,
  Skeleton,
  Textarea,
  toast,
} from "@deyloom/react";
import type {
  AccountProfile,
  AdminComment,
  CommentItem,
  CommentStatus,
  CommentTargetType,
} from "@malsa/shared";
import { useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { CinematicLink } from "../../cinematic/CinematicLink";
import { ShareCardButton } from "../../components/share/ShareCardDialog";
import { EmptyState, ErrorState } from "../../components/ui/EmptyState";
import { AdminPageHeader } from "../../components/admin/AdminPageHeader";
import { cn, formatDateTime, timeAgo } from "../../lib/format";
import {
  useAdminComments,
  useAdminReplyComment,
  useDeleteComment,
  qk,
  useMe,
  useModerateComment,
} from "../../lib/hooks";
import { usePageMeta } from "../../lib/meta";
import "../../styles/comments.css";

type StatusFilter = CommentStatus | "all";
type TargetFilter = CommentTargetType | "all";
type LocalReplies = Record<number, CommentItem[]>;
type DisplayReply = AdminComment | CommentItem;

interface AdminThread {
  root: AdminComment;
  /** Replies delivered as separate rows by the flat admin listing. */
  flatReplies: AdminComment[];
}

const MAX_LENGTH = 2000;

const STATUS_META: Record<CommentStatus, { label: string; tone: "success" | "warning" | "neutral" }> = {
  approved: { label: "已通过", tone: "success" },
  pending: { label: "待审核", tone: "warning" },
  rejected: { label: "已拒绝", tone: "neutral" },
};

/**
 * The admin endpoint may deliver threads either as nested `replies` or as a
 * flat list (every reply is its own row). Group both shapes into one thread
 * view so the UI stays stable while the backend evolves.
 */
function groupThreads(items: AdminComment[]): AdminThread[] {
  const byId = new Map<number, AdminComment>();
  for (const item of items) byId.set(item.id, item);

  const threads: AdminThread[] = [];
  const rootThreads = new Map<number, AdminThread>();
  const replyRows: AdminComment[] = [];

  for (const item of items) {
    if (item.parentId !== null && byId.has(item.parentId)) {
      replyRows.push(item);
      continue;
    }
    const thread: AdminThread = { root: item, flatReplies: [] };
    threads.push(thread);
    rootThreads.set(item.id, thread);
  }

  for (const reply of replyRows) {
    const parent = reply.parentId === null ? undefined : byId.get(reply.parentId);
    const rootId = parent && parent.parentId !== null ? parent.parentId : reply.parentId;
    const thread =
      (rootId === null ? undefined : rootThreads.get(rootId)) ??
      (reply.parentId === null ? undefined : rootThreads.get(reply.parentId));
    if (thread) thread.flatReplies.push(reply);
    else threads.push({ root: reply, flatReplies: [] });
  }

  for (const thread of threads) {
    thread.flatReplies.sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  }
  return threads;
}

function collectReplies(
  root: AdminComment,
  flatReplies: AdminComment[],
  localReplies: CommentItem[] | undefined,
): DisplayReply[] {
  const seen = new Set<number>();
  const replies: DisplayReply[] = [...root.replies, ...flatReplies, ...(localReplies ?? [])];
  return replies
    .filter((reply) => {
      if (seen.has(reply.id)) return false;
      seen.add(reply.id);
      return true;
    })
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt));
}

function buildAdminReply(
  parent: AdminComment,
  content: string,
  id: number,
  currentUser: AccountProfile | null,
): CommentItem {
  const author = currentUser
    ? {
        id: currentUser.id,
        displayName: currentUser.displayName,
        avatarUrl: currentUser.avatarUrl,
        role: currentUser.role,
        isAdmin: currentUser.role === "admin",
      }
    : { id: null, displayName: "站长", avatarUrl: "", role: "guest" as const, isAdmin: true };
  return {
    id,
    parentId: parent.parentId ?? parent.id,
    targetType: parent.targetType,
    content,
    createdAt: new Date().toISOString(),
    author,
    likeCount: 0,
    liked: false,
    replies: [],
  };
}

function CommentAvatar({ author }: { author: CommentItem["author"] }) {
  return (
    <Avatar size="xs">
      {author.avatarUrl ? <AvatarImage src={author.avatarUrl} alt="" /> : null}
      <AvatarFallback name={author.displayName} />
    </Avatar>
  );
}

function TargetLink({ comment }: { comment: AdminComment }) {
  if (comment.targetType === "guestbook") {
    return <CinematicLink to="/guestbook">留言板</CinematicLink>;
  }
  if (!comment.targetSlug) return <span>{comment.targetLabel}</span>;
  return (
    <CinematicLink to={`/posts/${encodeURIComponent(comment.targetSlug)}`}>
      《{comment.targetLabel}》
    </CinematicLink>
  );
}

function AdminReplyForm({
  comment,
  currentUser,
  onPosted,
  onCancel,
}: {
  comment: AdminComment;
  currentUser: AccountProfile | null;
  onPosted: (reply: CommentItem) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const reply = useAdminReplyComment();

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const content = value.trim();
    if (!content) {
      setError("回复不能为空");
      return;
    }
    setError("");
    reply.mutate(
      { id: comment.id, content },
      {
        onSuccess: ({ data }) => {
          onPosted(buildAdminReply(comment, content, data.id, currentUser));
          toast({ title: "回复已发送", variant: "success" });
        },
        onError: (mutationError) => {
          toast({
            title: "回复失败",
            description: mutationError instanceof Error ? mutationError.message : "请稍后再试",
            variant: "danger",
          });
        },
      },
    );
  };

  return (
    <form className="admin-comment__reply-form" onSubmit={submit} noValidate>
      <Textarea
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
          if (error) setError("");
        }}
        placeholder={`以站长身份回复 ${comment.author.displayName}…`}
        aria-label="管理员回复内容"
        maxLength={MAX_LENGTH}
        autoResize
        minRows={2}
        maxRows={6}
        invalid={Boolean(error)}
      />
      {error ? (
        <p className="admin-comment__reply-error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="admin-comment__reply-foot">
        <span className="admin-comment__reply-count">
          {value.length} / {MAX_LENGTH}
        </span>
        <div className="admin-comment__actions">
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            取消
          </Button>
          <Button
            type="submit"
            variant="solid"
            size="sm"
            loading={reply.isPending}
            endIcon={<DeyloomIcons.ArrowRightIcon />}
          >
            发送回复
          </Button>
        </div>
      </div>
    </form>
  );
}

function DeleteCommentButton({
  comment,
  onDeleted,
}: {
  comment: AdminComment;
  onDeleted: (id: number) => void;
}) {
  const remove = useDeleteComment();
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="ghost" tone="danger" size="sm">
          删除
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogTitle>删除这条留言？</AlertDialogTitle>
        <AlertDialogDescription>
          来自「{comment.author.displayName}」的留言及其回复将被永久删除。
        </AlertDialogDescription>
        <AlertDialogCancel>取消</AlertDialogCancel>
        <AlertDialogAction
          onClick={() => {
            remove.mutate(comment.id, {
              onSuccess: () => {
                onDeleted(comment.id);
                toast({ title: "留言已删除", variant: "success" });
              },
              onError: (error) =>
                toast({
                  title: "删除失败",
                  description: error instanceof Error ? error.message : undefined,
                  variant: "danger",
                }),
            });
          }}
        >
          确认删除
        </AlertDialogAction>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function readStatus(value: string | null): StatusFilter {
  return value === "approved" || value === "rejected" || value === "all" ? value : "pending";
}

function readTarget(value: string | null): TargetFilter {
  return value === "post" || value === "guestbook" ? value : "all";
}

function readPage(value: string | null): number {
  const parsed = Number.parseInt(value ?? "1", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

function threadItemIds(thread: AdminThread): number[] {
  return [
    thread.root.id,
    ...thread.root.replies.map((reply) => reply.id),
    ...thread.flatReplies.map((reply) => reply.id),
  ];
}

export default function AdminCommentsPage() {
  usePageMeta({ title: "评论管理 · 控制台" });
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const status = readStatus(params.get("status"));
  const targetType = readTarget(params.get("target"));
  const page = readPage(params.get("page"));
  const [replyTargetId, setReplyTargetId] = useState<number | null>(null);
  const [localReplies, setLocalReplies] = useState<LocalReplies>({});
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);

  const { data, isLoading, error, refetch } = useAdminComments({
    status,
    targetType,
    page,
    pageSize: 10,
  });
  const { data: currentUser } = useMe();
  const moderate = useModerateComment();
  const comments = data?.data ?? [];
  const meta = data?.meta;
  const threads = groupThreads(comments);
  const allSelected = threads.length > 0 && threads.every((thread) => selected.has(thread.root.id));
  const someSelected = threads.some((thread) => selected.has(thread.root.id));

  useEffect(() => {
    setSelected(new Set());
  }, [status, targetType, page]);

  const updateParams = (nextStatus: StatusFilter, nextTarget: TargetFilter, nextPage: number) => {
    const next = new URLSearchParams();
    if (nextStatus !== "pending") next.set("status", nextStatus);
    if (nextTarget !== "all") next.set("target", nextTarget);
    if (nextPage > 1) next.set("page", String(nextPage));
    setParams(next);
    setReplyTargetId(null);
  };

  const toggleThread = (rootId: number) => {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(rootId)) next.delete(rootId);
      else next.add(rootId);
      return next;
    });
  };

  const runBulkStatus = async (next: CommentStatus) => {
    const selectedThreads = threads.filter((thread) => selected.has(thread.root.id));
    if (selectedThreads.length === 0) return;
    setBulkBusy(true);
    try {
      const ids = [...new Set(selectedThreads.flatMap(threadItemIds))];
      const results = await Promise.allSettled(
        ids.map((id) => api.admin.setCommentStatus(id, next)),
      );
      const success = results.filter((result) => result.status === "fulfilled").length;
      const failed = results.length - success;
      await queryClient.invalidateQueries({ queryKey: ["admin", "comments"] });
      await queryClient.invalidateQueries({ queryKey: qk.adminStats });
      await queryClient.invalidateQueries({ queryKey: ["comments"] });
      await queryClient.invalidateQueries({ queryKey: ["guestbook"] });
      toast({
        title: next === "approved" ? `已通过 ${success} 条` : `已拒绝 ${success} 条`,
        description: failed > 0 ? `${failed} 条操作失败，请刷新后重试。` : undefined,
        variant: failed > 0 ? "danger" : "success",
      });
      setSelected(new Set());
      await refetch();
    } finally {
      setBulkBusy(false);
    }
  };

  const runBulkDelete = async () => {
    setBulkDeleteOpen(false);
    const selectedThreads = threads.filter((thread) => selected.has(thread.root.id));
    if (selectedThreads.length === 0) return;
    setBulkBusy(true);
    try {
      const results = await Promise.allSettled(
        selectedThreads.map((thread) => api.admin.deleteComment(thread.root.id)),
      );
      const success = results.filter((result) => result.status === "fulfilled").length;
      const failed = results.length - success;
      await queryClient.invalidateQueries({ queryKey: ["admin", "comments"] });
      await queryClient.invalidateQueries({ queryKey: qk.adminStats });
      await queryClient.invalidateQueries({ queryKey: ["comments"] });
      await queryClient.invalidateQueries({ queryKey: ["guestbook"] });
      toast({
        title: `已删除 ${success} 个评论串`,
        description: failed > 0 ? `${failed} 个操作失败，请刷新后重试。` : undefined,
        variant: failed > 0 ? "danger" : "success",
      });
      setSelected(new Set());
      await refetch();
    } finally {
      setBulkBusy(false);
    }
  };

  const changeStatus = (comment: AdminComment, next: CommentStatus) => {
    moderate.mutate(
      { id: comment.id, status: next },
      {
        onSuccess: () =>
          toast({
            title: next === "approved" ? "评论已通过" : "评论已拒绝",
            variant: "success",
          }),
        onError: (mutationError) =>
          toast({
            title: "操作失败",
            description: mutationError instanceof Error ? mutationError.message : undefined,
            variant: "danger",
          }),
      },
    );
  };

  const changeFilter = (nextStatus: StatusFilter, nextTarget: TargetFilter) => {
    updateParams(nextStatus, nextTarget, 1);
  };

  const clearLocalReplies = (id: number) => {
    setLocalReplies((previous) => {
      if (!(id in previous)) return previous;
      const next = { ...previous };
      delete next[id];
      return next;
    });
    if (replyTargetId === id) setReplyTargetId(null);
  };

  const statusBadge = (value: CommentStatus) => (
    <Badge variant="soft" tone={STATUS_META[value].tone} size="sm">
      {STATUS_META[value].label}
    </Badge>
  );

  return (
    <div className="admin-page">
      <AdminPageHeader kicker="MODERATION" title="评论管理" description="文章里的声音与留言板的来信，都在这里温柔地归位。" />

      <div className="admin-toolbar" role="group" aria-label="评论筛选">
        <SegmentedControl
          aria-label="按审核状态筛选"
          items={[
            { value: "pending", label: "待审核" },
            { value: "approved", label: "已通过" },
            { value: "rejected", label: "已拒绝" },
            { value: "all", label: "全部" },
          ]}
          value={status}
          onValueChange={(value) => changeFilter(value as StatusFilter, targetType)}
        />
        <SegmentedControl
          aria-label="按来源筛选"
          items={[
            { value: "all", label: "全部来源" },
            { value: "post", label: "文章" },
            { value: "guestbook", label: "留言板" },
          ]}
          value={targetType}
          onValueChange={(value) => changeFilter(status, value as TargetFilter)}
        />
        <span className="admin-toolbar__meta">共 {meta?.total ?? 0} 条</span>
        {threads.length > 0 ? (
          <Checkbox
            size="sm"
            label="全选本页"
            aria-label="全选当前页评论串"
            checked={allSelected}
            indeterminate={someSelected && !allSelected}
            onCheckedChange={() =>
              setSelected(allSelected ? new Set() : new Set(threads.map((thread) => thread.root.id)))
            }
          />
        ) : null}
      </div>

      {selected.size > 0 ? (
        <div className="admin-bulk-bar" role="region" aria-label="批量审核">
          <span className="admin-bulk-bar__count">已选择 {selected.size} 个评论串</span>
          <div className="admin-bulk-bar__actions">
            <Button variant="soft" size="sm" disabled={bulkBusy} onClick={() => void runBulkStatus("approved")}>
              批量通过
            </Button>
            <Button variant="outline" size="sm" disabled={bulkBusy} onClick={() => void runBulkStatus("rejected")}>
              批量拒绝
            </Button>
            <Button variant="ghost" tone="danger" size="sm" disabled={bulkBusy} onClick={() => setBulkDeleteOpen(true)}>
              批量删除
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
              取消选择
            </Button>
          </div>
        </div>
      ) : null}

      {isLoading ? (
        <div className="admin-comment-list" aria-busy="true">
          {[0, 1, 2].map((item) => (
            <div className="admin-comment" key={item}>
              <div className="admin-comment__who">
                <Skeleton variant="circle" width={26} height={26} />
                <Skeleton variant="text" width="24%" height={14} />
              </div>
              <Skeleton variant="text" lines={2} height={14} />
            </div>
          ))}
        </div>
      ) : error ? (
        <ErrorState
          title="评论列表暂时打不开"
          message={error instanceof Error ? error.message : "请稍后再试。"}
          action={
            <Button variant="outline" size="sm" onClick={() => void refetch()}>
              重新加载
            </Button>
          }
        />
      ) : threads.length === 0 ? (
        <EmptyState
          title={status === "pending" ? "没有待审核的留言" : "这里还没有留言"}
          description="等访客留下第一句话吧。"
        />
      ) : (
        <div className="admin-comment-list">
          {threads.map(({ root, flatReplies }) => {
            const replies = collectReplies(root, flatReplies, localReplies[root.id]);
            const latestReply = replies.length > 0 ? (replies[replies.length - 1] ?? null) : null;
            return (
              <article className="admin-comment" key={root.id}>
                <header className="admin-comment__head">
                  <div className="admin-comment__who">
                    <Checkbox
                      size="sm"
                      aria-label={`选择 ${root.author.displayName} 的评论串`}
                      checked={selected.has(root.id)}
                      onCheckedChange={() => toggleThread(root.id)}
                    />
                    <CommentAvatar author={root.author} />
                    <span className="admin-comment__author">{root.author.displayName}</span>
                    {root.author.isAdmin ? (
                      <Badge variant="soft" tone="accent" size="sm">
                        站长
                      </Badge>
                    ) : null}
                    {root.email ? <span className="admin-comment__email">{root.email}</span> : null}
                    {statusBadge(root.status)}
                    {root.parentId !== null ? (
                      <Badge variant="soft" tone="neutral" size="sm">
                        回复
                      </Badge>
                    ) : null}
                  </div>
                  <time
                    className="admin-comment__time"
                    dateTime={root.createdAt}
                    title={formatDateTime(root.createdAt)}
                  >
                    {timeAgo(root.createdAt)}
                  </time>
                </header>

                <p className="admin-comment__content">{root.content}</p>

                {replies.length > 0 ? (
                  <div className="admin-comment__replies" aria-label="已有回复">
                    {replies.map((reply) => {
                      const managed = "status" in reply ? reply : null;
                      return (
                        <div
                          className={cn("admin-comment__reply", reply.author.isAdmin && "is-admin")}
                          key={reply.id}
                        >
                          <div className="admin-comment__reply-head">
                            <span className="admin-comment__reply-author">
                              {reply.author.displayName}
                            </span>
                            {reply.author.isAdmin ? (
                              <Badge variant="soft" tone="accent" size="sm">
                                站长
                              </Badge>
                            ) : null}
                            {managed ? statusBadge(managed.status) : null}
                            <time
                              className="admin-comment__reply-time"
                              dateTime={reply.createdAt}
                              title={formatDateTime(reply.createdAt)}
                            >
                              {timeAgo(reply.createdAt)}
                            </time>
                          </div>
                          <p className="admin-comment__reply-content">{reply.content}</p>
                          {managed ? (
                            <div className="admin-comment__reply-actions">
                              {managed.status !== "approved" ? (
                                <Button
                                  variant="soft"
                                  size="sm"
                                  loading={
                                    moderate.isPending && moderate.variables?.id === managed.id
                                  }
                                  onClick={() => changeStatus(managed, "approved")}
                                >
                                  通过
                                </Button>
                              ) : null}
                              {managed.status !== "rejected" ? (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => changeStatus(managed, "rejected")}
                                >
                                  拒绝
                                </Button>
                              ) : null}
                              <DeleteCommentButton
                                comment={managed}
                                onDeleted={clearLocalReplies}
                              />
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                ) : null}

                {replyTargetId === root.id ? (
                  <AdminReplyForm
                    comment={root}
                    currentUser={currentUser ?? null}
                    onCancel={() => setReplyTargetId(null)}
                    onPosted={(replyItem) => {
                      setLocalReplies((previous) => ({
                        ...previous,
                        [root.id]: [...(previous[root.id] ?? []), replyItem],
                      }));
                      setReplyTargetId(null);
                    }}
                  />
                ) : null}

                <footer className="admin-comment__foot">
                  <span className="admin-comment__post">
                    来自 <TargetLink comment={root} />
                    {replies.length > 0 ? (
                      <span className="admin-comment__reply-total"> · {replies.length} 条回复</span>
                    ) : null}
                  </span>
                  <div className="admin-comment__actions">
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-expanded={replyTargetId === root.id}
                      onClick={() =>
                        setReplyTargetId((current) => (current === root.id ? null : root.id))
                      }
                    >
                      回复
                    </Button>
                    {latestReply ? (
                      <ShareCardButton
                        message={root}
                        reply={latestReply}
                        className="admin-comment__share"
                      />
                    ) : null}
                    {root.status !== "approved" ? (
                      <Button
                        variant="soft"
                        size="sm"
                        loading={moderate.isPending && moderate.variables?.id === root.id}
                        onClick={() => changeStatus(root, "approved")}
                      >
                        通过
                      </Button>
                    ) : null}
                    {root.status !== "rejected" ? (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => changeStatus(root, "rejected")}
                      >
                        拒绝
                      </Button>
                    ) : null}
                    <DeleteCommentButton comment={root} onDeleted={clearLocalReplies} />
                  </div>
                </footer>
              </article>
            );
          })}
        </div>
      )}

      {meta && meta.totalPages > 1 ? (
        <div className="admin-pager">
          <IconButton
            label="上一页"
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => updateParams(status, targetType, Math.max(1, page - 1))}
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
            onClick={() => updateParams(status, targetType, Math.min(meta.totalPages, page + 1))}
          >
            <DeyloomIcons.ChevronRightIcon />
          </IconButton>
        </div>
      ) : null}

      <AlertDialog open={bulkDeleteOpen} onOpenChange={setBulkDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogTitle>批量删除 {selected.size} 个评论串？</AlertDialogTitle>
          <AlertDialogDescription>
            选中的评论及其回复都会永久删除，此操作无法撤销。
          </AlertDialogDescription>
          <AlertDialogCancel>取消</AlertDialogCancel>
          <AlertDialogAction onClick={() => void runBulkDelete()}>
            确认批量删除
          </AlertDialogAction>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
