import { DeyloomIcons, SegmentedControl } from "@deyloom/react";
import { useMotionPreference, type MotionMode } from "./motion-preference";

/** Footer control for the cinematic intensity plus a replay button. */
export function MotionControl() {
  const { mode, systemReduced, setMode, replayIntro, reduceMotion } = useMotionPreference();

  return (
    <div className="motion-control">
      <span className="motion-control__label">动效</span>
      <SegmentedControl
        aria-label="动效模式"
        size="sm"
        items={[
          { value: "theatrical", label: "剧场" },
          { value: "calm", label: "克制" },
        ]}
        value={systemReduced ? "calm" : mode}
        onValueChange={(value) => setMode(value as MotionMode)}
        disabled={systemReduced}
      />
      {reduceMotion ? (
        <span className="motion-control__note">
          {systemReduced ? "已按系统设置减少动态" : "克制模式：不播放片头与大幅转场"}
        </span>
      ) : (
        <button
          type="button"
          className="motion-control__replay"
          onClick={() => {
            window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
            replayIntro();
          }}
        >
          <span className="motion-control__replay-icon">
            <DeyloomIcons.ArrowRightIcon />
          </span>
          重播开场
        </button>
      )}
    </div>
  );
}
