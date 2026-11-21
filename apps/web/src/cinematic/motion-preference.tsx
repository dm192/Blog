import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export type MotionMode = "theatrical" | "calm";

const STORAGE_KEY = "malsa-motion";
const QUERY_KEY = "motion";
const REDUCE_QUERY = "(prefers-reduced-motion: reduce)";

function readQueryMode(): MotionMode | null {
  if (typeof window === "undefined") return null;
  const value = new URLSearchParams(window.location.search).get(QUERY_KEY);
  return value === "calm" || value === "theatrical" ? value : null;
}

function readStoredMode(): MotionMode | null {
  if (typeof window === "undefined") return null;
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return value === "calm" || value === "theatrical" ? value : null;
  } catch {
    return null;
  }
}

function readSystemReduced(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia(REDUCE_QUERY).matches;
}

export interface MotionPreferenceValue {
  /** The user's saved preference (system accessibility may override it). */
  mode: MotionMode;
  /** What the UI should actually use after the accessibility override. */
  effectiveMode: MotionMode;
  setMode: (mode: MotionMode) => void;
  systemReduced: boolean;
  /** True when the cinematic system should fall back to quiet transitions. */
  reduceMotion: boolean;
  /** Increment to replay the intro on the current page (theatrical only). */
  replayIntro: () => void;
  replayToken: number;
}

const MotionPreferenceContext = createContext<MotionPreferenceValue | null>(null);

export function MotionPreferenceProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<MotionMode>(
    () => readQueryMode() ?? readStoredMode() ?? "theatrical",
  );
  const [systemReduced, setSystemReduced] = useState<boolean>(readSystemReduced);
  const [replayToken, setReplayToken] = useState(0);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(REDUCE_QUERY);
    const sync = () => setSystemReduced(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  const effectiveMode: MotionMode = systemReduced ? "calm" : mode;

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.dataset.motion = effectiveMode;
  }, [effectiveMode]);

  const setMode = useCallback((next: MotionMode) => {
    setModeState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* private mode */
    }
  }, []);

  const replayIntro = useCallback(() => {
    setReplayToken((token) => token + 1);
  }, []);

  const value = useMemo<MotionPreferenceValue>(
    () => ({
      mode,
      effectiveMode,
      setMode,
      systemReduced,
      reduceMotion: effectiveMode === "calm",
      replayIntro,
      replayToken,
    }),
    [mode, effectiveMode, setMode, systemReduced, replayIntro, replayToken],
  );

  return (
    <MotionPreferenceContext.Provider value={value}>{children}</MotionPreferenceContext.Provider>
  );
}

export function useMotionPreference(): MotionPreferenceValue {
  const value = useContext(MotionPreferenceContext);
  if (!value) {
    throw new Error("useMotionPreference must be used inside MotionPreferenceProvider");
  }
  return value;
}
