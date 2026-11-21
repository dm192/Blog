import { DEFAULT_SITE_SETTINGS } from "@malsa/shared";
import { useEffect, useRef, useState } from "react";
import { useSite } from "../lib/hooks";
import { cn } from "../lib/format";
import { BootSchematic } from "./BootSchematic";
import { SplitText } from "./SplitText";
import { IntroHud } from "./IntroHud";
import { resolveIntroPlan } from "./intro-policy";
import { useIntroPrefetch } from "./useIntroPrefetch";
import { useMotionPreference } from "./motion-preference";
import { isCinematicPath } from "./scenes";

type Phase = "playing" | "leaving" | "hidden";

const MIN_READY_MS = 3000;
const MAX_PLAY_MS = 4000;
const READY_HOLD_MS = 460;
const LEAVE_MS = 820;
const SKIP_LEAVE_MS = 240;
const REVEAL_TAIL_MS = 1500;

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function formatTimecode(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  const frames = Math.floor((ms % 1000) / 33.333);
  return `${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)}:${pad(frames)}`;
}

function stageFor(progress: number): string {
  if (progress >= 100) return "READY";
  if (progress >= 78) return "SYNCING AURORA";
  if (progress >= 52) return "CALIBRATING LENS";
  if (progress >= 24) return "MOUNTING ARCHIVE";
  return "COMPILING LIGHT";
}

const LOG_LINES = [
  { code: "01", label: "SIGNAL LINK", value: "ACQUIRED" },
  { code: "02", label: "ARCHIVE MOUNT", value: "OK" },
  { code: "03", label: "AURORA SYNC", value: "STABLE" },
];

/**
 * Full-screen cinematic opening. It covers the site while fonts, homepage data
 * and lazy route modules are prefetched, then peels away with a shutter cut.
 */
export function IntroSequence() {
  const { effectiveMode, replayToken } = useMotionPreference();
  const { data: site } = useSite();
  const settings = site?.settings ?? DEFAULT_SITE_SETTINGS;
  const initialPlan = useRef<{ play: boolean } | null>(null);
  if (initialPlan.current === null) {
    initialPlan.current = resolveIntroPlan({
      pathname: window.location.pathname,
      search: window.location.search,
      mode: effectiveMode,
    });
  }

  const [run, setRun] = useState(initialPlan.current.play ? 1 : 0);
  const [phase, setPhase] = useState<Phase>(initialPlan.current.play ? "playing" : "hidden");
  const [skipped, setSkipped] = useState(false);
  const [progress, setProgress] = useState(initialPlan.current.play ? 0 : 100);
  const [timecode, setTimecode] = useState("00:00:00");
  const prefetch = useIntroPrefetch(run > 0);
  const prefetchRef = useRef(prefetch);
  prefetchRef.current = prefetch;
  const skipRef = useRef<() => void>(() => undefined);
  const stage = stageFor(progress);

  // Footer "replay opening" — always a fresh run on the current public page.
  useEffect(() => {
    if (replayToken === 0) return;
    if (effectiveMode !== "theatrical") return;
    if (!isCinematicPath(window.location.pathname)) return;
    setRun((value) => value + 1);
  }, [replayToken, effectiveMode]);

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
    let disposed = false;
    let finalized = false;
    let leaving = false;
    let interval = 0;

    const addTimer = (id: number) => {
      timers.add(id);
      return id;
    };
    const clearTimers = () => {
      for (const id of timers) window.clearTimeout(id);
      timers.clear();
      if (interval) window.clearInterval(interval);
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

    const start = performance.now();
    let revealTimer = 0;

    const finish = () => {
      if (disposed) return;
      disposed = true;
      clearTimers();
      restore();
      setPhase("hidden");
      delete root.dataset.cinemaStart;
      root.dataset.cinema = "reveal";
      revealTimer = window.setTimeout(() => {
        root.dataset.cinema = "ready";
      }, REVEAL_TAIL_MS);
    };

    const beginLeave = (fast: boolean) => {
      if (leaving) return;
      leaving = true;
      setSkipped(fast);
      setPhase("leaving");
      setProgress(100);
      root.dataset.cinema = "reveal";
      addTimer(window.setTimeout(finish, fast ? SKIP_LEAVE_MS : LEAVE_MS));
    };

    const finalize = () => {
      if (finalized) return;
      finalized = true;
      setProgress(100);
      addTimer(window.setTimeout(() => beginLeave(false), READY_HOLD_MS));
    };

    const tick = () => {
      if (disposed) return;
      const elapsed = performance.now() - start;
      setTimecode(formatTimecode(elapsed));
      if (!leaving) {
        const timed = Math.min(88, (elapsed / 3200) * 88);
        // Prefetch readiness caps how far the honest bar may run; it never
        // teleports to a high value just because the local API answered fast.
        const readyCap = Math.min(92, 16 + prefetchRef.current.progress * 76);
        setProgress(Math.round(Math.min(timed, readyCap)));
      }
      if (!finalized && ((elapsed >= MIN_READY_MS && prefetchRef.current.done) || elapsed >= MAX_PLAY_MS)) {
        finalize();
      }
    };

    tick();
    interval = window.setInterval(tick, 90);
    skipRef.current = () => beginLeave(true);

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        beginLeave(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.clearTimeout(revealTimer);
      clearTimers();
      restore();
      root.dataset.cinema = "ready";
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

      <IntroHud
        progress={progress}
        stage={stage}
        timecode={timecode}
        brandLatin={settings.brandLatin}
      />

      <div className="cine-intro__stage" aria-hidden={phase === "leaving"}>
        <div className="cine-intro__outline" aria-hidden>
          {settings.brandLatin}
        </div>
        <div className="cine-intro__copy">
          <span className="cine-intro__kicker">
            <span className="cine-intro__dot" aria-hidden />
            {settings.introKicker}
          </span>
          <h1 className="cine-intro__wordmark" aria-label={settings.siteTitle}>
            <SplitText text={settings.siteTitle} />
          </h1>
          <span className="cine-intro__subtitle">{settings.introSubtitle}</span>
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

      {phase !== "leaving" ? (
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
        {phase === "leaving" ? "正在进入小窝" : stage}
      </p>
    </div>
  );
}
