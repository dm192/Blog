import type { CSSProperties } from "react";
import type { CoverTone } from "@malsa/shared";
import { cn } from "../../lib/format";
import { BrandMark } from "./BrandMark";

interface PostCoverProps {
  tone: CoverTone;
  imageUrl?: string;
  className?: string;
  variant?: "card" | "hero" | "thumb";
  /** When set, the cover participates in a shared-element route transition. */
  transitionName?: string;
}

/**
 * Generated aurora cover art. Images are optional: when a cover URL exists it
 * is layered under the same gradient treatment so custom uploads still look
 * native to the site.
 */
export function PostCover({
  tone,
  imageUrl,
  className,
  variant = "card",
  transitionName,
}: PostCoverProps) {
  return (
    <div
      className={cn(
        "cover",
        `cover--${tone}`,
        `cover--${variant}`,
        transitionName && "cover--vt",
        className,
      )}
      style={
        transitionName
          ? ({ "--vt-cover": transitionName } as CSSProperties)
          : undefined
      }
      aria-hidden="true"
    >
      {imageUrl ? (
        <img className="cover__image" src={imageUrl} alt="" loading="lazy" decoding="async" />
      ) : null}
      <span className="cover__wash" />
      <span className="cover__orb" />
      <span className="cover__ring cover__ring--a" />
      <span className="cover__ring cover__ring--b" />
      <span className="cover__grid" />
      <span className="cover__mark">
        <BrandMark size={variant === "hero" ? 72 : 40} />
      </span>
    </div>
  );
}
