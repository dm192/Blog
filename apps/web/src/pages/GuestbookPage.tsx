import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Badge,
  Button,
  DeyloomIcons,
  Field,
  Skeleton,
  Textarea,
  toast,
} from "@deyloom/react";
import { DEFAULT_SITE_SETTINGS } from "@malsa/shared";
import type { AuthUser, CommentItem } from "@malsa/shared";
import { useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { CinematicLink } from "../cinematic/CinematicLink";
import { ShareCardButton } from "../components/share/ShareCardDialog";
import { EmptyState, ErrorState } from "../components/ui/EmptyState";
import { Pagination } from "../components/ui/Pagination";
import { cn, formatDateTime, timeAgo } from "../lib/format";
import {
  useCreateGuestbookMessage,
  useGuestbook,
  useLikeComment,
  useMe,
  useReplyComment,
  useSite,
} from "../lib/hooks";
import { usePageMeta } from "../lib/meta";
import "../styles/guestbook.css";

const MAX_LENGTH = 2000;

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

function GuestbookAvatar({
  author,
  size = "sm",
}: {
  author: CommentItem["author"];
  size?: "xs" | "sm" | "md";
}) {
  return (
    <Avatar size={size}>
      {author.avatarUrl ? <AvatarImage src={author.avatarUrl} alt="" /> : null}
      <AvatarFallback name={author.displayName} />
    </Avatar>
  );
}

function GuestbookTime({ value }: { value: string }) {
  return (
    <time className="guestbook-time" dateTime={value} title={formatDateTime(value)}>
      {timeAgo(value)}
    </time>
  );
}

function GuestbookSkeleton() {
  return (
    <div className="guestbook-skeleton-list" aria-busy="true" aria-hidden="true">
      {[0, 1, 2].map((item) => (
        <div className="guestbook-skeleton" key={item}>
          <Skeleton variant="circle" width={42} height={42} />
          <div className="guestbook-skeleton__body">
            <Skeleton variant="text" width="30%" height={13} />
            <Skeleton variant="text" lines={2} height={13} />
            <Skeleton variant="text" width="42%" height={10} />
          </div>
        </div>
      ))}
    </div>
  );
}

function GuestbookReplyForm({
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
    <form className="guestbook-reply-form" onSubmit={submit} noValidate>
      <Textarea
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
          if (error) setError("");
        }}
        placeholder="回应这句话…"
        aria-label="回复内容"
        maxLength={MAX_LENGTH}
        autoResize
        minRows={2}
        maxRows={6}
        invalid={Boolean(error)}
      />
      {error ? (
        <p className="guestbook-reply-form__error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="guestbook-reply-form__foot">
        <span className="guestbook-reply-form__count">
          {value.length} / {MAX_LENGTH}
        </span>
        <div className="guestbook-reply-form__actions">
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

interface GuestbookMessageCardProps {
  message: CommentItem;
  index: number;
  currentUser: AuthUser | null;
  likePending: boolean;
  replyPending: boolean;
  replyTargetId: number | null;
  onLike: (message: CommentItem) => void;
  onReply: (message: CommentItem) => void;
  onSubmitReply: (message: CommentItem, content: string) => void;
  onCancelReply: () => void;
}

function GuestbookMessageCard({
  message,
  index,
  currentUser,
  likePending,
  replyPending,
  replyTargetId,
  onLike,
  onReply,
  onSubmitReply,
  onCancelReply,
}: GuestbookMessageCardProps) {
  const latestReply = message.replies.length > 0 ? (message.replies[message.replies.length - 1] ?? null) : null;

  return (
    <li className="guestbook-message">
      <header className="guestbook-message__head">
        <GuestbookAvatar author={message.author} size="md" />
        <div className="guestbook-message__who">
          <div className="guestbook-message__name-row">
            <span className="guestbook-message__name">{message.author.displayName}</span>
            {message.author.isAdmin ? (
              <Badge variant="soft" tone="accent" size="sm">
                站长
              </Badge>
            ) : null}
          </div>
          <GuestbookTime value={message.createdAt} />
        </div>
        <span className="guestbook-message__index" aria-hidden="true">
          NO.{String(index + 1).padStart(2, "0")}
        </span>
      </header>

      <p className="guestbook-message__content">{message.content}</p>

      <div className="guestbook-message__actions">
        <button
          type="button"
          className={cn("guestbook-action", message.liked && "is-liked")}
          aria-pressed={message.liked}
          aria-label={`${message.liked ? "取消点赞" : "点赞"}，当前 ${message.likeCount} 个赞`}
          disabled={likePending}
          onClick={() => onLike(message)}
        >
          <HeartIcon filled={message.liked} />
          <span className="guestbook-action__count">{message.likeCount}</span>
          <span className="guestbook-action__label">{message.liked ? "已赞" : "点赞"}</span>
        </button>
        <button
          type="button"
          className="guestbook-action"
          aria-label={`回复 ${message.author.displayName}`}
          aria-expanded={replyTargetId === message.id}
          onClick={() => onReply(message)}
        >
          <ReplyIcon />
          <span className="guestbook-action__label">回复</span>
        </button>
        {latestReply ? (
          <ShareCardButton
            message={message}
            reply={latestReply}
            className="guestbook-share"
          />
        ) : null}
        {!currentUser ? (
          <span className="guestbook-message__hint">登录后可点赞与回复</span>
        ) : null}
      </div>

      {message.replies.length > 0 ? (
        <div className="guestbook-replies" role="list" aria-label={`${message.author.displayName} 收到的回复`}>
          {message.replies.map((reply) => (
            <div
              className={cn("guestbook-reply", reply.author.isAdmin && "is-admin")}
              role="listitem"
              key={reply.id}
            >
              <GuestbookAvatar author={reply.author} size="xs" />
              <div className="guestbook-reply__body">
                <div className="guestbook-reply__head">
                  <span className="guestbook-reply__author">{reply.author.displayName}</span>
                  {reply.author.isAdmin ? (
                    <Badge variant="soft" tone="accent" size="sm">
                      站长
                    </Badge>
                  ) : null}
                  <GuestbookTime value={reply.createdAt} />
                </div>
                <p className="guestbook-reply__content">{reply.content}</p>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {replyTargetId === message.id ? (
        <GuestbookReplyForm
          pending={replyPending}
          onSubmit={(content) => onSubmitReply(message, content)}
          onCancel={onCancelReply}
        />
      ) : null}
    </li>
  );
}

export default function GuestbookPage() {
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number.parseInt(params.get("page") ?? "1", 10) || 1);
  const [draft, setDraft] = useState("");
  const [contentError, setContentError] = useState("");
  const [pendingNote, setPendingNote] = useState<string | null>(null);
  const [replyTargetId, setReplyTargetId] = useState<number | null>(null);

  const { data: site } = useSite();
  const settings = site?.settings ?? DEFAULT_SITE_SETTINGS;
  const { data: dataPage, isLoading, isFetching, error, refetch } = useGuestbook(page);
  const { data: currentUser, isLoading: meLoading } = useMe();
  const create = useCreateGuestbookMessage();
  const like = useLikeComment();
  const reply = useReplyComment();

  const user = currentUser ?? null;
  const messages = dataPage?.data ?? [];
  const meta = dataPage?.meta;
  const loginHref = `/login?returnTo=${encodeURIComponent("/guestbook")}`;

  usePageMeta({
    title: `留言板 · ${settings.siteTitle}`,
    description: "留言板是这间小窝开着门的房间，留下你的声音与回声。",
  });

  const goFirstPage = () => {
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        next.delete("page");
        return next;
      },
      { replace: true },
    );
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
    create.mutate(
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
            setPendingNote(result.message);
          } else {
            setPendingNote(null);
            goFirstPage();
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

  const onLike = (message: CommentItem) => {
    if (!user) {
      toast({
        title: "登录后才能点赞",
        description: "登录后就可以给喜欢的留言点一颗心。",
      });
      return;
    }
    like.mutate(message.id, {
      onError: (likeError) => {
        toast({
          title: "点赞失败",
          description: likeError instanceof Error ? likeError.message : "请稍后再试",
          variant: "danger",
        });
      },
    });
  };

  const onReply = (message: CommentItem) => {
    if (!user) {
      toast({
        title: "登录后才能回复",
        description: "登录后就可以回应这句话。",
      });
      return;
    }
    setReplyTargetId((current) => (current === message.id ? null : message.id));
  };

  const onSubmitReply = (message: CommentItem, content: string) => {
    reply.mutate(
      { id: message.id, content },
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

  return (
    <div className="guestbook-page">
      <header className="guestbook-hero">
        <div className="guestbook-hero__hud" aria-hidden="true">
          <span className="guestbook-hero__code">07</span>
          <span className="guestbook-hero__hud-line" />
          <span className="guestbook-hero__hud-label">GUESTBOOK</span>
        </div>
        <span className="kicker">GUESTBOOK · TRANSMISSION</span>
        <h1 className="guestbook-hero__title gradient-text">留言板</h1>
        <p className="guestbook-hero__lead">
          这里没有算法，只有到访过的声音。留下一句话，让彼此的频率短暂重合。
        </p>
        <div className="guestbook-hero__meta">
          <span>
            共 <strong>{meta?.total ?? "—"}</strong> 条留言
          </span>
          <span className="guestbook-hero__sep" aria-hidden="true" />
          <span>新留言会出现在最前面</span>
          {isFetching && !isLoading ? (
            <span className="guestbook-hero__refreshing" role="status">
              信号更新中…
            </span>
          ) : null}
        </div>
        <span className="guestbook-hero__scan" aria-hidden="true" />
      </header>

      <section className="guestbook-composer" aria-labelledby="guestbook-composer-title">
        <div className="guestbook-composer__head">
          <span className="kicker">LEAVE A SIGNAL</span>
          <h2 id="guestbook-composer-title" className="guestbook-composer__title">
            留下你的声音
          </h2>
        </div>

        {meLoading ? (
          <div className="guestbook-composer__skeleton" aria-hidden="true">
            <Skeleton variant="circle" width={42} height={42} />
            <Skeleton variant="rect" height={104} />
          </div>
        ) : user ? (
          <form className="guestbook-form" onSubmit={onSubmit} noValidate>
            <div className="guestbook-form__top">
              <Avatar size="md">
                {user.avatarUrl ? <AvatarImage src={user.avatarUrl} alt="" /> : null}
                <AvatarFallback name={user.displayName} />
              </Avatar>
              <div className="guestbook-form__body">
                <Field label="想对这里说的话" required error={contentError || undefined}>
                  <Textarea
                    value={draft}
                    onChange={(event) => {
                      setDraft(event.target.value);
                      if (contentError) setContentError("");
                    }}
                    placeholder="写下一句话，让留言板亮起来…"
                    maxLength={MAX_LENGTH}
                    autoResize
                    minRows={3}
                    maxRows={8}
                  />
                </Field>
                <div className="guestbook-form__foot">
                  <span className="guestbook-form__meta">
                    <span>
                      以 <strong>{user.displayName}</strong> 的身份留言
                    </span>
                    <span className="guestbook-form__count">
                      {draft.length} / {MAX_LENGTH}
                    </span>
                  </span>
                  <Button
                    type="submit"
                    variant="solid"
                    size="md"
                    loading={create.isPending}
                    endIcon={<DeyloomIcons.ArrowRightIcon />}
                  >
                    发射留言
                  </Button>
                </div>
              </div>
            </div>
          </form>
        ) : (
          <div className="guestbook-login">
            <div className="guestbook-login__copy">
              <strong>登录后留言</strong>
              <p>留言需要先登录。你的昵称与头像会一起出现，让回声有个名字。</p>
            </div>
            <Button asChild variant="solid" size="md" endIcon={<DeyloomIcons.ArrowRightIcon />}>
              <CinematicLink to={loginHref}>登录后留言</CinematicLink>
            </Button>
          </div>
        )}

        {pendingNote ? (
          <p className="guestbook-pending" role="status">
            <span className="guestbook-pending__badge">待审核</span>
            {pendingNote}
          </p>
        ) : null}
      </section>

      <section className="guestbook-thread" aria-labelledby="guestbook-thread-title">
        <div className="guestbook-thread__head">
          <h2 id="guestbook-thread-title" className="guestbook-thread__title">
            回声列表
          </h2>
          <span className="guestbook-thread__count" aria-label={`共 ${meta?.total ?? 0} 条留言`}>
            {meta?.total ?? 0}
          </span>
        </div>

        {isLoading ? (
          <GuestbookSkeleton />
        ) : error ? (
          <ErrorState
            title="留言板信号中断"
            message={error instanceof Error ? error.message : "请稍后再试。"}
            action={
              <Button variant="outline" size="sm" onClick={() => void refetch()}>
                重新连接
              </Button>
            }
          />
        ) : messages.length === 0 ? (
          <EmptyState
            title="留言板还很安静"
            description="写下第一句话，让这里开始有回声。"
            action={
              !user ? (
                <CinematicLink className="text-link" to={loginHref}>
                  登录后留言 <DeyloomIcons.ArrowRightIcon />
                </CinematicLink>
              ) : undefined
            }
          />
        ) : (
          <ol className="guestbook-list">
            {messages.map((message, index) => (
              <GuestbookMessageCard
                key={message.id}
                message={message}
                index={index}
                currentUser={user}
                likePending={like.isPending && like.variables === message.id}
                replyPending={reply.isPending}
                replyTargetId={replyTargetId}
                onLike={onLike}
                onReply={onReply}
                onSubmitReply={onSubmitReply}
                onCancelReply={() => setReplyTargetId(null)}
              />
            ))}
          </ol>
        )}

        {meta ? <Pagination page={page} totalPages={meta.totalPages} className="guestbook-pager" /> : null}
      </section>

      <footer className="guestbook-foot">
        <CinematicLink to="/posts" className="text-link">
          去读几篇文章 <DeyloomIcons.ArrowRightIcon />
        </CinematicLink>
        <CinematicLink to="/about" className="text-link">
          关于这间小窝 <DeyloomIcons.ArrowRightIcon />
        </CinematicLink>
      </footer>
    </div>
  );
}
