import { useEffect, type RefObject } from "react";

/**
 * Marks prose blocks as they enter the viewport. The actual transition lives in
 * CSS, so reduced-motion users simply see the static content.
 */
export function useArticleScene(
  ref: RefObject<HTMLElement | null>,
  contentKey: string,
  enabled: boolean,
): void {
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const nodes = Array.from(
      root.querySelectorAll<HTMLElement>(
        ".prose__heading, .code-block, .prose__figure, blockquote",
      ),
    );

    if (!enabled) {
      for (const node of nodes) node.classList.add("cine-inview");
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add("cine-inview");
          observer.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -12% 0px", threshold: 0.01 },
    );

    for (const node of nodes) {
      node.classList.remove("cine-inview");
      observer.observe(node);
    }

    return () => observer.disconnect();
  }, [ref, contentKey, enabled]);
}
