import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useMotionPreference } from "./motion-preference";
import { sceneForPath, type SceneMeta } from "./scenes";
import { useViewTransitionSupport } from "./use-view-transition";

type ShutterPhase = "idle" | "cover" | "reveal";

interface BadgeState {
  scene: SceneMeta;
  path: string;
}

const BADGE_DURATION = 1600;

/**
 * HUD choreography around navigations:
 * - capable browsers use native View Transitions (styled in cinematic.css)
 * - everyone else gets a shutter cut
 * - a small scene stamp appears after each successful scene change
 */
export function SceneTransition() {
  const location = useLocation();
  const { reduceMotion } = useMotionPreference();
  const supportsViewTransitions = useViewTransitionSupport();
  const [badge, setBadge] = useState<BadgeState | null>(null);
  const [shutter, setShutter] = useState<ShutterPhase>("idle");
  const [shutterScene, setShutterScene] = useState<SceneMeta | null>(null);
  const previousPath = useRef(location.pathname);
  const timers = useRef<Set<number>>(new Set());

  const clearTimers = () => {
    for (const timer of timers.current) window.clearTimeout(timer);
    timers.current.clear();
  };

  useEffect(() => clearTimers, []);

  useLayoutEffect(() => {
    if (previousPath.current === location.pathname) return;
    previousPath.current = location.pathname;
    const { scene, cinematic } = sceneForPath(location.pathname);
    clearTimers();

    if (!cinematic || reduceMotion) {
      setBadge(null);
      setShutter("idle");
      return;
    }

    setBadge({ scene, path: location.pathname });
    timers.current.add(window.setTimeout(() => setBadge(null), BADGE_DURATION));

    if (!supportsViewTransitions) {
      setShutterScene(scene);
      setShutter("cover");
      timers.current.add(
        window.setTimeout(() => {
          setShutter("reveal");
          timers.current.add(window.setTimeout(() => setShutter("idle"), 620));
        }, 180),
      );
    }

    return () => {
      clearTimers();
    };
  }, [location.pathname, reduceMotion, supportsViewTransitions]);

  return (
    <>
      {badge ? (
        <div className="scene-badge" key={badge.path} aria-hidden="true">
          <span className="scene-badge__code">SCN {badge.scene.code}</span>
          <span className="scene-badge__label">{badge.scene.label}</span>
          <span className="scene-badge__line" />
        </div>
      ) : null}

      {shutter !== "idle" && shutterScene ? (
        <div className="scene-shutter" data-phase={shutter} aria-hidden="true">
          <span className="scene-shutter__panel scene-shutter__panel--1" />
          <span className="scene-shutter__panel scene-shutter__panel--2" />
          <span className="scene-shutter__panel scene-shutter__panel--3" />
          <span className="scene-shutter__panel scene-shutter__panel--4" />
          <div className="scene-shutter__label">
            <span>SCN {shutterScene.code}</span>
            <strong>{shutterScene.label}</strong>
          </div>
        </div>
      ) : null}
    </>
  );
}
