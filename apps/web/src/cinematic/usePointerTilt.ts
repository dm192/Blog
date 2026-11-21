import { useEffect, type RefObject } from "react";
import { useMotionPreference } from "./motion-preference";

/**
 * Feeds a small 3D tilt into CSS variables on the element. Only active for
 * fine pointers and theatrical motion; the CSS stays responsible for the look.
 */
export function usePointerTilt(ref: RefObject<HTMLElement | null>, maxDegrees = 6): void {
  const { reduceMotion } = useMotionPreference();

  useEffect(() => {
    const element = ref.current;
    if (!element || reduceMotion) return;
    if (typeof window.matchMedia !== "function") return;
    if (!window.matchMedia("(pointer: fine)").matches) return;

    let frame = 0;
    let nextX = 0;
    let nextY = 0;
    const apply = () => {
      frame = 0;
      element.style.setProperty("--tilt-x", `${nextX.toFixed(2)}deg`);
      element.style.setProperty("--tilt-y", `${nextY.toFixed(2)}deg`);
    };
    const onMove = (event: PointerEvent) => {
      const rect = element.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const x = (event.clientX - rect.left) / rect.width - 0.5;
      const y = (event.clientY - rect.top) / rect.height - 0.5;
      nextX = -y * maxDegrees;
      nextY = x * maxDegrees;
      if (!frame) frame = window.requestAnimationFrame(apply);
    };
    const reset = () => {
      nextX = 0;
      nextY = 0;
      if (!frame) frame = window.requestAnimationFrame(apply);
    };

    element.addEventListener("pointermove", onMove);
    element.addEventListener("pointerleave", reset);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      element.removeEventListener("pointermove", onMove);
      element.removeEventListener("pointerleave", reset);
      element.style.removeProperty("--tilt-x");
      element.style.removeProperty("--tilt-y");
    };
  }, [ref, reduceMotion, maxDegrees]);
}
