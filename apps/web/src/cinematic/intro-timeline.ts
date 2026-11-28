export type IntroPhase = "playing" | "ready" | "covering" | "revealing" | "hidden";

/** All timings are in milliseconds and shared by UI, CSS and tests. */
export const INTRO_TIMING = {
  minReadyMs: 3000,
  maxPlayMs: 4000,
  readyHoldMs: 400,
  readyRampMs: 220,
  coverInMs: 180,
  shutterOutMs: 720,
  shutterMaxDelayMs: 120,
  overlayBufferMs: 80,
  skipMs: 300,
  revealTailMs: 1300,
} as const;

export const READY_PROGRESS = 100;

export function timedProgress(elapsedMs: number): number {
  const capped = Math.min(3200, Math.max(0, elapsedMs));
  return (capped / 3200) * 88;
}

/**
 * Displayed percentage. It can stop at the prefetch cap until the timeline is
 * ready, then ramps forward; it never regresses.
 */
export function nextDisplayProgress(args: {
  current: number;
  elapsedMs: number;
  readyAtMs: number | null;
  prefetchProgress: number;
  finalized: boolean;
}): number {
  const { current, elapsedMs, readyAtMs, prefetchProgress, finalized } = args;
  let target: number;
  if (finalized && readyAtMs !== null) {
    const ramp = Math.min(1, Math.max(0, (elapsedMs - readyAtMs) / INTRO_TIMING.readyRampMs));
    // Ease-out ramp from the current value to 100.
    const eased = 1 - (1 - ramp) ** 3;
    target = current + (READY_PROGRESS - current) * eased;
  } else {
    const readinessCap = Math.min(92, 16 + Math.max(0, Math.min(1, prefetchProgress)) * 76);
    target = Math.min(timedProgress(elapsedMs), readinessCap);
  }
  return Math.max(current, Math.min(100, Math.round(target)));
}

export function stageForProgress(progress: number): string {
  if (progress >= 100) return "READY";
  if (progress >= 78) return "SYNCING AURORA";
  if (progress >= 52) return "CALIBRATING LENS";
  if (progress >= 24) return "MOUNTING ARCHIVE";
  return "COMPILING LIGHT";
}

export function shutterTotalMs(): number {
  return (
    INTRO_TIMING.shutterOutMs +
    INTRO_TIMING.shutterMaxDelayMs +
    INTRO_TIMING.overlayBufferMs
  );
}

export function shouldFinalize(args: {
  elapsedMs: number;
  prefetchDone: boolean;
}): boolean {
  return (
    (args.elapsedMs >= INTRO_TIMING.minReadyMs && args.prefetchDone) ||
    args.elapsedMs >= INTRO_TIMING.maxPlayMs
  );
}
