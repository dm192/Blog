import { describe, expect, it } from "vitest";
import {
  INTRO_TIMING,
  nextDisplayProgress,
  shouldFinalize,
  shutterTotalMs,
  stageForProgress,
  timedProgress,
} from "./intro-timeline";

describe("introTimeline", () => {
  it("ramps display progress monotonically before finalize", () => {
    let current = 0;
    for (let elapsed = 0; elapsed <= 4000; elapsed += 100) {
      current = nextDisplayProgress({
        current,
        elapsedMs: elapsed,
        readyAtMs: null,
        prefetchProgress: 1,
        finalized: false,
      });
    }
    expect(current).toBeGreaterThanOrEqual(88);
    expect(current).toBeLessThanOrEqual(96);
  });

  it("never regresses after reaching READY", () => {
    let current = nextDisplayProgress({
      current: 0,
      elapsedMs: 3500,
      readyAtMs: 3000,
      prefetchProgress: 1,
      finalized: true,
    });
    const peak = current;
    for (let elapsed = 3500; elapsed <= 5000; elapsed += 50) {
      current = nextDisplayProgress({
        current,
        elapsedMs: elapsed,
        readyAtMs: 3000,
        prefetchProgress: 1,
        finalized: true,
      });
      expect(current).toBeGreaterThanOrEqual(peak);
    }
    expect(current).toBe(100);
  });

  it("waits for the minimum intro time even when prefetch is instant", () => {
    expect(shouldFinalize({ elapsedMs: 2999, prefetchDone: true })).toBe(false);
    expect(shouldFinalize({ elapsedMs: 3000, prefetchDone: true })).toBe(true);
    expect(shouldFinalize({ elapsedMs: 4000, prefetchDone: false })).toBe(true);
  });

  it("keeps stage thresholds forward-only at the ready boundary", () => {
    expect(stageForProgress(99)).toBe("SYNCING AURORA");
    expect(stageForProgress(100)).toBe("READY");
  });

  it("allows overlay removal only after the last shutter has finished", () => {
    expect(shutterTotalMs()).toBe(
      INTRO_TIMING.shutterOutMs + INTRO_TIMING.shutterMaxDelayMs + INTRO_TIMING.overlayBufferMs,
    );
    expect(shutterTotalMs()).toBeGreaterThan(INTRO_TIMING.shutterOutMs);
  });

  it("caps ambient progress at the prefetch readiness limit", () => {
    expect(timedProgress(0)).toBe(0);
    expect(timedProgress(1600)).toBe(44);
    expect(timedProgress(3200)).toBe(88);
    expect(timedProgress(9000)).toBe(88);
  });
});
