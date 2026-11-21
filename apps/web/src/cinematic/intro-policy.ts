import { isCinematicPath } from "./scenes";
import type { MotionMode } from "./motion-preference";

export type IntroReason = "admin" | "calm" | "disabled" | "default" | "forced";

export interface IntroPlan {
  play: boolean;
  forced: boolean;
  reason: IntroReason;
}

export interface IntroPolicyInput {
  pathname: string;
  search: string;
  mode: MotionMode;
  /** Programmatic replay from the footer. */
  replay?: boolean;
}

/**
 * The intro plays on every full document load of a public page (by product
 * decision), unless it is explicitly disabled, the path is admin, the visitor
 * prefers calm motion, or the system asks for reduced motion.
 */
export function resolveIntroPlan({
  pathname,
  search,
  mode,
  replay = false,
}: IntroPolicyInput): IntroPlan {
  if (!isCinematicPath(pathname)) return { play: false, forced: false, reason: "admin" };
  if (mode !== "theatrical") return { play: false, forced: false, reason: "calm" };

  // An explicit replay from the footer wins over the QA/share disable flag.
  if (replay) return { play: true, forced: true, reason: "forced" };

  const params = new URLSearchParams(search);
  const flag = params.get("intro");
  if (flag === "0") return { play: false, forced: false, reason: "disabled" };
  if (flag === "1") return { play: true, forced: true, reason: "forced" };
  return { play: true, forced: false, reason: "default" };
}
