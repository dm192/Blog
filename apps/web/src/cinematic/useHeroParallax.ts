import { useEffect, type RefObject } from "react";
import { useMotionPreference } from "./motion-preference";

/**
 * Feeds a capped scroll offset into a CSS variable on the given element.
 * Individual `translate`/`rotate` properties in CSS consume it, so it composes
 * with the intro's transform animations instead of fighting them.
 */
export function useHeroParallax(ref: RefObject<HTMLElement | null>): void {
  const { reduceMotion: reduced } = useMotionPreference();

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (reduced) {
      element.style.removeProperty("--hero-scroll");
      return;
    }

    let frame = 0;
    const update = () => {
      frame = 0;
      const offset = Math.min(Math.max(window.scrollY, 0), window.innerHeight * 1.4);
      element.style.setProperty("--hero-scroll", `${offset.toFixed(1)}px`);
    };
    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      element.style.removeProperty("--hero-scroll");
    };
  }, [ref, reduced]);
}
