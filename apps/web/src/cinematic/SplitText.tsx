import type { CSSProperties } from "react";

interface SplitTextProps {
  text: string;
  className?: string;
  /** Character(s) rendered with the accent colour class. */
  accent?: string;
}

/**
 * Renders text as per-grapheme spans for staged CSS reveals. The visible
 * characters are aria-hidden; callers must expose the full text on the parent
 * (aria-label) so screen readers do not read one character at a time.
 */
export function SplitText({ text, className, accent = "の" }: SplitTextProps) {
  return (
    <span className={`split-text${className ? ` ${className}` : ""}`} aria-hidden="true">
      {Array.from(text).map((char, index) => (
        <span
          // Grapheme order is stable for a given title; index is a safe key.
          key={`${char}-${index}`}
          className={`split-text__char${char === accent ? " is-accent" : ""}`}
          style={{ "--split-index": index } as CSSProperties}
        >
          {char === " " ? "\u00A0" : char}
        </span>
      ))}
    </span>
  );
}
