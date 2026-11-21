import { useState } from "react";
import type { PostDetail } from "@malsa/shared";
import { cn } from "../../lib/format";
import { useLike } from "../../lib/hooks";

function HeartIcon({ filled }: { filled: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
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

export function LikeButton({ post }: { post: PostDetail }) {
  const mutation = useLike(post.slug);
  const [bump, setBump] = useState(0);
  const liked = mutation.data?.data.liked ?? post.liked;
  const likes = mutation.data?.data.likes ?? post.likes;

  const onClick = () => {
    setBump((value) => value + 1);
    mutation.mutate();
  };

  return (
    <button
      type="button"
      className={cn("like-button", liked && "is-liked")}
      aria-pressed={liked}
      onClick={onClick}
      disabled={mutation.isPending}
      key={bump}
    >
      <span className="like-button__icon">
        <HeartIcon filled={liked} />
      </span>
      <span className="like-button__count">{likes}</span>
      <span className="like-button__label">{liked ? "已喜欢" : "喜欢"}</span>
    </button>
  );
}
