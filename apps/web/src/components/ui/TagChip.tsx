import { Link } from "react-router-dom";
import { cn } from "../../lib/format";

interface TagChipProps {
  name: string;
  slug?: string;
  count?: number;
  size?: "sm" | "md" | "lg";
  className?: string;
  as?: "link" | "span";
}

export function TagChip({ name, slug, count, size = "md", className, as = "link" }: TagChipProps) {
  const content = (
    <>
      <span>{name}</span>
      {typeof count === "number" ? <span className="tag-chip__count">{count}</span> : null}
    </>
  );
  const classes = cn("tag-chip", `tag-chip--${size}`, className);
  if (as === "span" || !slug) {
    return <span className={classes}>{content}</span>;
  }
  return (
    <Link to={`/posts?tag=${encodeURIComponent(slug)}`} className={classes}>
      {content}
    </Link>
  );
}
