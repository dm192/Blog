import { useEffect, useRef, useState } from "react";
import { useSite } from "../lib/hooks";
import { cn } from "../lib/format";
import { BootSchematic } from "./BootSchematic";
import { SplitText } from "./SplitText";
import { IntroHud } from "./IntroHud";
import { handOffBootSplash } from "./boot-handoff";
import { readBootIdentity, type BootIdentity } from "./boot-identity";
import {
  INTRO_TIMING,
  nextDisplayProgress,
  shouldFinalize,
  shutterTotalMs,
  stageForProgress,
  type IntroPhase,
} from "./intro-timeline";
import { resolveIntroPlan } from "./intro-policy";
import { useIntroPrefetch } from "./useIntroPrefetch";
import { useMotionPreference } from "./motion-preference";
import { isCinematicPath } from "./scenes";

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function formatTimecode(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  const frames = Math.floor((ms % 1000) / 33.333);
  return `${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)}:${pad(frames)}`;
}

const LOG_LINES = [
  { code: "01", label: "SIGNAL LINK", value: "ACQUIRED" },
  { code: "02", label: "ARCHIVE MOUNT", value: "OK" },
  { code: "03", label: "AURORA SYNC", value: "STABLE" },
];

/**
 * Full-screen cinematic opening. It covers the site while fonts, homepage data
 * and lazy route modules are prefetched, then closes a set of shutters and
 * performs a camera reveal of the page beneath.
 */
export function IntroSequence() {
  const { effectiveMode, replayToken } = useMotionPreference();
  const { data: site } = useSite();
  const initialPlan = useRef<{ play: boolean } | null>(null);
  if (initialPlan.current === null) {
    initialPlan.current = resolveIntroPlan({
      pathname: window.location.pathname,
      search: window.location.search,
      mode: effectiveMode,
    });
  }

  const initialPlay = initialPlan.current.play;
  const [run, setRun] = useState(initialPlay ? 1 : 0);
  const [phase, setPhase] = useState<IntroPhase>(initialPlay ? "playing" : "hidden");
  const [skipped, setSkipped] = useState(false);
  const [progress, setProgress] = useState(initialPlay ? 0 : 100);
  const [timecode, setTimecode] = useState("00:00:00");
  const [identity, setIdentity] = useState<BootIdentity>(() => readBootIdentity());
  const prefetch = useIntroPrefetch(run > 0);
  const prefetchRef = useRef(prefetch);
  prefetchRef.current = prefetch;
  const skipRef = useRef<() => void>(() => undefined);
  const handledReplayToken = useRef(0);

  const ready = phase === "ready";
  const stage = ready && progress >= 96 ? "READY" : stageForProgress(progress);

  // A replay uses the current admin-editable identity; the first play freezes
  // the server-injected identity so a slow site query cannot rewrite the
  // wordmark halfway through the opening.
  useEffect(() => {
    if (replayToken === 0) return;
    if (handledReplayToken.current === replayToken) return;
    if (effectiveMode !== "theatrical") return;
    if (!isCinematicPath(window.location.pathname)) return;
    handledReplayToken.current = replayToken;
    if (site?.settings) {
      setIdentity({
        siteTitle: site.settings.siteTitle,
        brandLatin: site.settings.brandLatin,
        brandSubtitle: site.settings.brandSubtitle,
        introSubtitle: site.settings.introSubtitle,
        introKicker: site.settings.introKicker,
      });
    }
    setRun((value) => value + 1);
  }, [replayToken, effectiveMode, site]);

  // If there is no intro for this route, retire the static splash immediately.
  useEffect(() => {
    if (!initialPlay) handOffBootSplash({ immediate: true });
  }, [initialPlay]);

  // If the visitor switches to calm while the sequence runs, cut it short.
  useEffect(() => {
    if (effectiveMode !== "theatrical" && phase !== "hidden") {
      skipRef.current();
    }
  }, [effectiveMode, phase]);

  useEffect(() => {
    if (run === 0) return;

    const root = document.documentElement;
    const shell = document.querySelector<HTMLElement>(".site-shell");
    const body = document.body;
    const previousOverflow = body.style.overflow;
    const timers = new Set<number>();
    let frame = 0;
    let disposed = false;
    let finished = false;
    let readyAtMs: number | null = null;
    let coverStarted = false;
    let revealStarted = false;
    let displayProgress = 0;
    let lastTimecode = "";
    let skipTimer = 0;
    let readyTimer = 0;

    const addTimer = (id: number) => {
      timers.add(id);
      return id;
    };
    const clearTimers = () => {
      for (const id of timers) window.clearTimeout(id);
      timers.clear();
      if (frame) window.cancelAnimationFrame(frame);
      frame = 0;
      if (skipTimer) window.clearTimeout(skipTimer);
      if (readyTimer) window.clearTimeout(readyTimer);
    };
    const restore = () => {
      if (shell) {
        shell.removeAttribute("inert");
        shell.removeAttribute("aria-hidden");
      }
      body.style.overflow = previousOverflow;
    };

    setSkipped(false);
    setPhase("playing");
    setProgress(0);
    setTimecode("00:00:00");
    root.dataset.cinema = "playing";
    root.dataset.cinemaStart = String(performance.now());
    body.style.overflow = "hidden";
    if (shell) {
      shell.setAttribute("inert", "");
      shell.setAttribute("aria-hidden", "true");
    }
    // The static splash is still above the intro at this point. Hand it off
    // only after the intro has painted, so there is never an empty frame.
    handOffBootSplash();

    const start = performance.now();

    const finish = () => {
      if (disposed || finished) return;
      finished = true;
      disposed = true;
      clearTimers();
      restore();
      setPhase("hidden");
      delete root.dataset.cinemaStart;
      root.dataset.cinema = "reveal";
      readyTimer = window.setTimeout(() => {
        root.dataset.cinema = "ready";
      }, INTRO_TIMING.revealTailMs);
    };

    const beginCover = () => {
      if (disposed || finished || readyAtMs === null || coverStarted) return;
      coverStarted = true;
      setPhase("covering");
      setProgress(100);
      root.dataset.cinema = "cover";
      addTimer(window.setTimeout(beginReveal, INTRO_TIMING.coverInMs));
    };

    const beginReveal = () => {
      if (disposed || finished || revealStarted) return;
      revealStarted = true;
      setPhase("revealing");
      setProgress(100);
      root.dataset.cinema = "reveal";
      // Keep the overlay mounted long enough for the last staggered shutter to
      // finish its animation; the extra buffer also covers slow compositors.
      addTimer(window.setTimeout(finish, shutterTotalMs()));
    };

    const finalize = () => {
      if (readyAtMs !== null || disposed) return;
      readyAtMs = performance.now() - start;
      setPhase("ready");
      addTimer(window.setTimeout(beginCover, INTRO_TIMING.readyHoldMs));
    };

    const tick = () => {
      if (disposed || finished) return;
      const elapsed = performance.now() - start;
      const timestamp = formatTimecode(elapsed);
      if (timestamp !== lastTimecode) {
        lastTimecode = timestamp;
        setTimecode(timestamp);
      }

      if (readyAtMs === null && shouldFinalize({ elapsedMs: elapsed, prefetchDone: prefetchRef.current.done })) {
        finalize();
      }

      const next = nextDisplayProgress({
        current: displayProgress,
        elapsedMs: elapsed,
        readyAtMs,
        prefetchProgress: prefetchRef.current.progress,
        finalized: readyAtMs !== null,
      });
      if (next !== displayProgress) {
        displayProgress = next;
        setProgress(next);
      }
      frame = window.requestAnimationFrame(tick);
    };

    // Small helper kept local so the visual state and timer state agree.
    const phaseAfter = (at: number | null, elapsed: number): IntroPhase =>
      at === null ? "playing" : elapsed >= at + INTRO_TIMING.readyHoldMs ? "covering" : "ready";

    // The setter/timer might miss a beat if the tab was backgrounded; this
    // interval is the authority for starting the curtain.
    addTimer(
      window.setInterval(() => {
        if (disposed || finished || readyAtMs === null) return;
        if (phaseAfter(readyAtMs, performance.now() - start) === "covering") {
          // beginCover is idempotent via the readyAt guard plus phase checks.
          if (root.dataset.cinema !== "cover") beginCover();
        }
      }, 120),
    );

    frame = window.requestAnimationFrame(tick);
    addTimer(window.setTimeout(finalize, INTRO_TIMING.maxPlayMs));

    const skip = () => {
      if (disposed || finished) return;
      finished = true;
      disposed = true;
      clearTimers();
      setSkipped(true);
      setProgress(100);
      root.dataset.cinema = "reveal";
      skipTimer = window.setTimeout(() => {
        restore();
        setPhase("hidden");
        delete root.dataset.cinemaStart;
        readyTimer = window.setTimeout(() => {
          root.dataset.cinema = "ready";
        }, 700);
      }, INTRO_TIMING.skipMs);
    };

    skipRef.current = skip;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        skip();
      }
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      clearTimers();
      if (!finished) restore();
      if (root.dataset.cinema !== "reveal") root.dataset.cinema = "ready";
    };
  }, [run]);

  if (phase === "hidden") return null;

  return (
    <div
      className={cn("cine-intro", `cine-intro--${phase}`, skipped && "cine-intro--skip")}
      data-phase={phase}
      data-skipped={skipped ? "true" : undefined}
    >
      <div className="cine-intro__backdrop" aria-hidden />
      <div className="cine-intro__grain" aria-hidden />
      <div className="cine-intro__scanlines" aria-hidden />
      <span className="cine-intro__letterbox cine-intro__letterbox--top" aria-hidden />
      <span className="cine-intro__letterbox cine-intro__letterbox--bottom" aria-hidden />

      <IntroHud progress={progress} stage={stage} timecode={timecode} brandLatin={identity.brandLatin} />

      <div
        className="cine-intro__stage"
        aria-hidden={phase === "covering" || phase === "revealing"}
      >
        <div className="cine-intro__outline" aria-hidden>
          {identity.brandLatin}
        </div>
        <div className="cine-intro__copy">
          <span className="cine-intro__kicker">
            <span className="cine-intro__dot" aria-hidden />
            {identity.introKicker}
          </span>
          <h1 className="cine-intro__wordmark" aria-label={identity.siteTitle}>
            <SplitText text={identity.siteTitle} />
          </h1>
          <span className="cine-intro__subtitle">{identity.introSubtitle}</span>
          <ul className="cine-intro__log" aria-hidden="true">
            {LOG_LINES.map((line) => (
              <li key={line.code}>
                <span className="cine-intro__log-code">{line.code}</span>
                <span className="cine-intro__log-label">{line.label}</span>
                <b>{line.value}</b>
              </li>
            ))}
          </ul>
        </div>
        <div className="cine-intro__schematic-wrap" aria-hidden="true">
          <BootSchematic />
        </div>
      </div>

      <div className="cine-intro__shutters" aria-hidden="true">
        <span className="cine-intro__shutter cine-intro__shutter--1" />
        <span className="cine-intro__shutter cine-intro__shutter--2" />
        <span className="cine-intro__shutter cine-intro__shutter--3" />
        <span className="cine-intro__shutter cine-intro__shutter--4" />
        <span className="cine-intro__shutter cine-intro__shutter--5" />
      </div>

      {phase === "playing" || phase === "ready" ? (
        <button
          type="button"
          className="cine-skip"
          onClick={() => skipRef.current()}
          aria-label="跳过开场动画"
        >
          <span className="cine-skip__label">SKIP SEQUENCE</span>
          <span className="cine-skip__key">ESC</span>
        </button>
      ) : null}

      <p className="sr-only" aria-live="polite">
        {phase === "covering" || phase === "revealing" ? "正在进入小窝" : stage}
      </p>
    </div>
  );
}
