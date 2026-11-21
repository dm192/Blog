import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Badge,
  Button,
  DeyloomIcons,
  Field,
  IconButton,
  SegmentedControl,
  Skeleton,
  Textarea,
  toast,
} from "@deyloom/react";
import type { AuthUser, CommentItem } from "@malsa/shared";
import { useMemo, useState, type FormEvent } from "react";
import { useLocation } from "react-router-dom";
import { CinematicLink } from "../../cinematic/CinematicLink";
import { cn, formatDateTime, timeAgo } from "../../lib/format";
import {
  useComments,
  useDeleteOwnComment,
  useLikeComment,
  useMe,
  useReplyComment,
  useSubmitComment,
} from "../../lib/hooks";
import "../../styles/comments.css";

const MAX_LENGTH = 2000;

type SortMode = "newest" | "oldest";

interface PendingComment {
  content: string;
  message: string;
  comment: CommentItem | null;
}

function HeartIcon({ filled }: { filled: boolean }) {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 20.3S3.8 15.5 3.8 9.7A4.7 4.7 0 0 1 12 6.4a4.7 4.7 0 0 1 8.2 3.3c0 5.8-8.2 10.6-8.2 10.6Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
        fill={filled ? "currentColor" : "none"}
      />
    </svg>
  );
}

function ReplyIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M9.5 7 4.5 12l5 5M4.5 12h9a6 6 0 0 1 6 6v1"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M4 7h16M9.5 7V4.5h5V7M6.5 7l.9 12.2a1 1 0 0 0 1 .8h7.2a1 1 0 0 0 1-.8L17.5 7"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CommentAvatar({ author, size = "sm" }: { author: CommentItem["author"]; size?: "xs" | "sm" | "md" }) {
  return (
    <Avatar size={size}>
      {author.avatarUrl ? <AvatarImage src={author.avatarUrl} alt="" /> : null}
      <AvatarFallback name={author.displayName} />
    </Avatar>
  );
}

function CommentTime({ value }: { value: string }) {
  return (
    <time className="comment-time" dateTime={value} title={formatDateTime(value)}>
      {timeAgo(value)}
    </time>
  );
}

function PendingCommentCard({ pending }: { pending: PendingComment }) {
  const author = pending.comment?.author;
  return (
    <div className="comment-pending" role="status">
      <div className="comment-pending__head">
        <Avatar size="sm">
          {author?.avatarUrl ? <AvatarImage src={author.avatarUrl} alt="" /> : null}
          <AvatarFallback name={author?.displayName ?? "我"} />
        </Avatar>
        <span className="comment-pending__author">{author?.displayName ?? "我"}</span>
        <Badge variant="soft" tone="warning" size="sm">
          待审核
        </Badge>
      </div>
      <p className="comment-pending__content">{pending.content}</p>
      <p className="comment-pending__note">{pending.message}</p>
    </div>
  );
}

function InlineReplyForm({
  pending,
  onSubmit,
  onCancel,
}: {
  pending: boolean;
  onSubmit: (content: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const content = value.trim();
    if (!content) {
      setError("回复不能为空");
      return;
    }
    setError("");
    onSubmit(content);
  };

  return (
    <form className="comment-reply-form" onSubmit={submit} noValidate>
      <Textarea
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
          if (error) setError("");
        }}
        placeholder="回复 ta，说点什么…"
        aria-label="回复内容"
        maxLength={MAX_LENGTH}
        autoResize
        minRows={2}
        maxRows={6}
        invalid={Boolean(error)}
      />
      {error ? (
        <p className="comment-reply-form__error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="comment-reply-form__foot">
        <span className="comment-reply-form__count">
          {value.length} / {MAX_LENGTH}
        </span>
        <div className="comment-reply-form__actions">
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            取消
          </Button>
          <Button type="submit" variant="solid" size="sm" loading={pending}>
            发送回复
          </Button>
        </div>
      </div>
    </form>
  );
}

interface CommentRowProps {
  comment: CommentItem;
  currentUser: AuthUser | null;
  isReply?: boolean;
  likePending: boolean;
  deletePending: boolean;
  onLike: (comment: CommentItem) => void;
  onReply: (comment: CommentItem) => void;
  onDelete: (comment: CommentItem) => void;
}

function CommentRow({
  comment,
  currentUser,
  isReply = false,
  likePending,
  deletePending,
  onLike,
  onReply,
  onDelete,
}: CommentRowProps) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const canDelete = Boolean(
    currentUser &&
      (currentUser.role === "admin" ||
        (comment.author.id !== null && comment.author.id === currentUser.id)),
  );

  return (
    <div className={cn("comment-card", isReply && "comment-card--reply")}>
      <CommentAvatar author={comment.author} size={isReply ? "xs" : "sm"} />
      <div className="comment-card__body">
        <header className="comment-card__head">
          <span className="comment-card__author">{comment.author.displayName}</span>
          {comment.author.isAdmin ? (
            <Badge variant="soft" tone="accent" size="sm">
              站长
            </Badge>
          ) : null}
          <CommentTime value={comment.createdAt} />
        </header>
        <p className="comment-card__content">{comment.content}</p>
        <footer className="comment-card__actions">
          <button
            type="button"
            className={cn("comment-action", comment.liked && "is-liked")}
            aria-pressed={comment.liked}
            aria-label={`${comment.liked ? "取消点赞" : "点赞"}，当前 ${comment.likeCount} 个赞`}
            disabled={likePending}
            onClick={() => onLike(comment)}
          >
            <HeartIcon filled={comment.liked} />
            <span className="comment-action__count">{comment.likeCount}</span>
            <span className="comment-action__label">{comment.liked ? "已赞" : "点赞"}</span>
          </button>
          <button
            type="button"
            className="comment-action"
            aria-label={`回复 ${comment.author.displayName}`}
            onClick={() => onReply(comment)}
          >
            <ReplyIcon />
            <span className="comment-action__label">回复</span>
          </button>
          {canDelete ? (
            confirmingDelete ? (
              <span className="comment-confirm" role="group" aria-label="确认删除这条留言">
                <span className="comment-confirm__text">确定删除？</span>
                <button
                  type="button"
                  className="comment-confirm__yes"
                  disabled={deletePending}
                  onClick={() => {
                    setConfirmingDelete(false);
                    onDelete(comment);
                  }}
                >
                  删除
                </button>
                <button
                  type="button"
                  className="comment-confirm__no"
                  onClick={() => setConfirmingDelete(false)}
                >
                  取消
                </button>
              </span>
            ) : (
              <button
                type="button"
                className="comment-action comment-action--danger"
                aria-label="删除这条留言"
                onClick={() => setConfirmingDelete(true)}
              >
                <TrashIcon />
                <span className="comment-action__label">删除</span>
              </button>
            )
          ) : null}
        </footer>
      </div>
    </div>
  );
}

export function CommentsSection({
  slug,
  initialCount = 0,
}: {
  slug: string;
  initialCount?: number;
}) {
  const location = useLocation();
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<SortMode>("newest");
  const [draft, setDraft] = useState("");
  const [contentError, setContentError] = useState("");
  const [pendingComment, setPendingComment] = useState<PendingComment | null>(null);
  const [replyTargetId, setReplyTargetId] = useState<number | null>(null);

  const { data, isLoading, isFetching, error, refetch } = useComments(slug, page);
  const { data: currentUser, isLoading: meLoading } = useMe();
  const submit = useSubmitComment(slug);
  const reply = useReplyComment();
  const like = useLikeComment();
  const remove = useDeleteOwnComment();

  const user = currentUser ?? null;
  const returnTo = `${location.pathname}${location.search}`;
  const loginHref = `/login?returnTo=${encodeURIComponent(returnTo)}`;
  const comments = data?.data ?? [];
  const total = data?.meta?.total ?? initialCount;
  const totalPages = data?.meta?.totalPages ?? 0;

  const sortedComments = useMemo(() => {
    const list = [...comments];
    if (sort === "newest") list.reverse();
    return list;
  }, [comments, sort]);

  const goPage = (target: number) => {
    setPage(target);
    setReplyTargetId(null);
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const content = draft.trim();
    if (!content) {
      setContentError("留言不能为空");
      return;
    }
    if (content.length > MAX_LENGTH) {
      setContentError(`留言最多 ${MAX_LENGTH} 个字符`);
      return;
    }
    setContentError("");
    submit.mutate(
      { content },
      {
        onSuccess: ({ data: result }) => {
          toast({
            title: result.status === "approved" ? "留言已发布" : "留言已提交",
            description: result.message,
            variant: result.status === "approved" ? "success" : "default",
          });
          setDraft("");
          if (result.status === "pending") {
            setPendingComment({ content, message: result.message, comment: result.comment });
          } else {
            setPendingComment(null);
            setSort("newest");
            setPage(1);
          }
        },
        onError: (mutationError) => {
          toast({
            title: "留言发送失败",
            description: mutationError instanceof Error ? mutationError.message : "请稍后再试",
            variant: "danger",
          });
        },
      },
    );
  };

  const onLike = (comment: CommentItem) => {
    if (!user) {
      toast({
        title: "登录后才能点赞",
        description: "登录后就可以给喜欢的留言点一颗心。",
      });
      return;
    }
    like.mutate(comment.id, {
      onError: (likeError) => {
        toast({
          title: "点赞失败",
          description: likeError instanceof Error ? likeError.message : "请稍后再试",
          variant: "danger",
        });
      },
    });
  };

  const onReply = (comment: CommentItem) => {
    if (!user) {
      toast({
        title: "登录后才能回复",
        description: "登录后就可以加入这段对话。",
      });
      return;
    }
    setReplyTargetId((current) => (current === comment.id ? null : comment.id));
  };

  const onDelete = (comment: CommentItem) => {
    remove.mutate(comment.id, {
      onSuccess: () => {
        toast({ title: "留言已删除", variant: "success" });
        if (replyTargetId === comment.id) setReplyTargetId(null);
      },
      onError: (deleteError) => {
        toast({
          title: "删除失败",
          description: deleteError instanceof Error ? deleteError.message : "请稍后再试",
          variant: "danger",
        });
      },
    });
  };

  const onSubmitReply = (comment: CommentItem, content: string) => {
    reply.mutate(
      { id: comment.id, content },
      {
        onSuccess: ({ data: result }) => {
          toast({
            title: result.status === "approved" ? "回复已发布" : "回复已提交",
            description: result.message,
            variant: result.status === "approved" ? "success" : "default",
          });
          setReplyTargetId(null);
        },
        onError: (mutationError) => {
          toast({
            title: "回复发送失败",
            description: mutationError instanceof Error ? mutationError.message : "请稍后再试",
            variant: "danger",
          });
        },
      },
    );
  };

  const renderCommentRow = (comment: CommentItem, isReply = false) => (
    <CommentRow
      comment={comment}
      currentUser={user}
      isReply={isReply}
      likePending={like.isPending && like.variables === comment.id}
      deletePending={remove.isPending && remove.variables === comment.id}
      onLike={onLike}
      onReply={onReply}
      onDelete={onDelete}
    />
  );

  return (
    <section className="comments" aria-labelledby="comments-title">
      <header className="comments__head">
        <div className="comments__heading">
          <span className="kicker">TRANSMISSIONS</span>
          <div className="comments__title-row">
            <h2 id="comments-title" className="comments__title">
              留言
            </h2>
            <span className="comments__count" aria-label={`共 ${total} 条留言`}>
              {total}
            </span>
            {isFetching && !isLoading ? (
              <span className="comments__refreshing" role="status">
                更新中…
              </span>
            ) : null}
          </div>
          <p className="comments__hint">温柔的话语会被留下，广告会被悄悄收起。</p>
        </div>
        <div className="comments__sort">
          <SegmentedControl
            aria-label="留言排序方式"
            size="sm"
            items={[
              { value: "newest", label: "最新" },
              { value: "oldest", label: "最早" },
            ]}
            value={sort}
            onValueChange={(value) => setSort(value === "oldest" ? "oldest" : "newest")}
          />
        </div>
      </header>

      {meLoading ? (
        <div className="comments__composer-skeleton" aria-hidden="true">
          <Skeleton variant="circle" width={42} height={42} />
          <Skeleton variant="rect" height={104} />
        </div>
      ) : user ? (
        <form className="comment-composer" onSubmit={onSubmit} noValidate>
          <div className="comment-composer__top">
            <Avatar size="md">
              {user.avatarUrl ? <AvatarImage src={user.avatarUrl} alt="" /> : null}
              <AvatarFallback name={user.displayName} />
            </Avatar>
            <div className="comment-composer__body">
              <Field label="想说的话" required error={contentError || undefined}>
                <Textarea
                  value={draft}
                  onChange={(event) => {
                    setDraft(event.target.value);
                    if (contentError) setContentError("");
                  }}
                  placeholder="写下你此刻的想法…"
                  maxLength={MAX_LENGTH}
                  autoResize
                  minRows={4}
                  maxRows={10}
                />
              </Field>
              <div className="comment-composer__footer">
                <span className="comment-composer__meta">
                  <span>
                    以 <strong>{user.displayName}</strong> 的身份留言
                  </span>
                  <span className="comment-composer__count">
                    {draft.length} / {MAX_LENGTH}
                  </span>
                </span>
                <Button
                  type="submit"
                  variant="solid"
                  size="md"
                  loading={submit.isPending}
                  endIcon={<DeyloomIcons.ArrowRightIcon />}
                >
                  留下这句话
                </Button>
              </div>
            </div>
          </div>
        </form>
      ) : (
        <div className="comments__login">
          <div className="comments__login-copy">
            <strong>登录后留言</strong>
            <p>留言需要先登录。头像是你的帐号头像，昵称也会一起显示。</p>
          </div>
          <Button asChild variant="solid" size="md" endIcon={<DeyloomIcons.ArrowRightIcon />}>
            <CinematicLink to={loginHref}>登录后留言</CinematicLink>
          </Button>
        </div>
      )}

      <div className="comment-list" aria-busy={isLoading}>
        {isLoading ? (
          <div className="comment-list__loading" aria-hidden="true">
            {[0, 1, 2].map((item) => (
              <div className="comment-skeleton" key={item}>
                <Skeleton variant="circle" width={34} height={34} />
                <div className="comment-skeleton__body">
                  <Skeleton variant="text" width="28%" height={12} />
                  <Skeleton variant="text" lines={2} height={12} />
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="comments__state" role="alert">
            <strong>留言暂时加载失败</strong>
            <p>{error instanceof Error ? error.message : "请稍后再试。"}</p>
            <Button variant="outline" size="sm" onClick={() => void refetch()}>
              重新加载
            </Button>
          </div>
        ) : sortedComments.length === 0 ? (
          <div className="comments__empty">
            <span className="comments__empty-glyph" aria-hidden="true">
              ✳
            </span>
            <p>还没有留言。要不要成为第一个在这里留下声音的人？</p>
            {!user && !meLoading ? (
              <CinematicLink className="text-link" to={loginHref}>
                登录后留言 <DeyloomIcons.ArrowRightIcon />
              </CinematicLink>
            ) : null}
          </div>
        ) : (
          sortedComments.map((comment) => (
            <article className="comment-thread" key={comment.id}>
              {renderCommentRow(comment)}
              {comment.replies.length > 0 ? (
                <div
                  className="comment-thread__replies"
                  role="list"
                  aria-label={`${comment.author.displayName} 的回复`}
                >
                  {comment.replies.map((child) => (
                    <div className="comment-thread__reply" role="listitem" key={child.id}>
                      {renderCommentRow(child, true)}
                      {replyTargetId === child.id ? (
                        <InlineReplyForm
                          pending={reply.isPending}
                          onSubmit={(content) => onSubmitReply(child, content)}
                          onCancel={() => setReplyTargetId(null)}
                        />
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : null}
              {replyTargetId === comment.id ? (
                <InlineReplyForm
                  pending={reply.isPending}
                  onSubmit={(content) => onSubmitReply(comment, content)}
                  onCancel={() => setReplyTargetId(null)}
                />
              ) : null}
            </article>
          ))
        )}
      </div>

      {pendingComment ? <PendingCommentCard pending={pendingComment} /> : null}

      {totalPages > 1 ? (
        <nav className="comments__pager" aria-label="留言分页">
          <IconButton
            label="上一页留言"
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => goPage(Math.max(1, page - 1))}
          >
            <span className="pagination__chev pagination__chev--prev">
              <DeyloomIcons.ChevronRightIcon />
            </span>
          </IconButton>
          <span className="comments__pager-info">
            第 {page} / {totalPages} 页
          </span>
          <IconButton
            label="下一页留言"
            variant="outline"
            size="sm"
            disabled={page >= totalPages}
            onClick={() => goPage(Math.min(totalPages, page + 1))}
          >
            <DeyloomIcons.ChevronRightIcon />
          </IconButton>
        </nav>
      ) : null}

      <p className="comments__back">
        <CinematicLink to="/posts">← 回到全部文章</CinematicLink>
      </p>
    </section>
  );
}
