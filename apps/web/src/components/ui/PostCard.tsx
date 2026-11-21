import { DeyloomIcons } from "@deyloom/react";
import type { PostSummary } from "@malsa/shared";
import { CinematicLink, useCinematicNavigation } from "../../cinematic/CinematicLink";
import { cn, formatDate, readingLabel } from "../../lib/format";
import { PostCover } from "./PostCover";

interface PostCardProps {
  post: PostSummary;
  variant?: "default" | "featured" | "row" | "bento";
  className?: string;
  /** Override whether the excerpt is rendered. */
  showSummary?: boolean;
}

export function PostCard({ post, variant = "default", className, showSummary }: PostCardProps) {
  const { enabled: cinematicTransitions } = useCinematicNavigation();
  const withSummary = showSummary ?? (variant === "featured" || variant === "row");
  const showSummaryLine = showSummary === true || (showSummary === undefined && withSummary);
  return (
    <CinematicLink
      to={`/posts/${encodeURIComponent(post.slug)}`}
      className={cn("post-card", `post-card--${variant}`, className)}
    >
      <PostCover
        tone={post.coverTone}
        imageUrl={post.coverUrl || undefined}
        variant={variant === "row" ? "thumb" : variant === "featured" ? "hero" : "card"}
        className="post-card__cover"
        transitionName={cinematicTransitions ? `post-cover-${post.id}` : undefined}
      />
      <div className="post-card__body">
        <div className="post-card__eyebrow">
          {post.featured ? <span className="post-card__pin">✳ 置顶</span> : null}
          <span>{formatDate(post.publishedAt, "short")}</span>
          <span className="post-card__sep" aria-hidden />
          <span>{readingLabel(post.readingMinutes)}</span>
        </div>
        <h3 className="post-card__title">{post.title}</h3>
        {showSummaryLine ? <p className="post-card__summary">{post.summary}</p> : null}
        <div className="post-card__footer">
          <div className="post-card__tags">
            {post.tags.slice(0, 3).map((tag) => (
              <span className="tag-chip tag-chip--sm tag-chip--static" key={tag.id}>
                {tag.name}
              </span>
            ))}
          </div>
          <span className="post-card__arrow" aria-hidden>
            <DeyloomIcons.ArrowRightIcon />
          </span>
        </div>
      </div>
    </CinematicLink>
  );
}
