interface IntroHudProps {
  progress: number;
  stage: string;
  timecode: string;
  brandLatin: string;
}

/** Ivory line-work chrome around the intro stage. Purely decorative. */
export function IntroHud({ progress, stage, timecode, brandLatin }: IntroHudProps) {
  return (
    <div className="cine-hud" aria-hidden="true">
      <span className="cine-hud__corner cine-hud__corner--tl" />
      <span className="cine-hud__corner cine-hud__corner--tr" />
      <span className="cine-hud__corner cine-hud__corner--bl" />
      <span className="cine-hud__corner cine-hud__corner--br" />

      <div className="cine-hud__top">
        <span className="cine-hud__tag">
          <span className="cine-hud__signal" />
          {brandLatin} // OFFLINE ARCHIVE
        </span>
        <span className="cine-hud__tag cine-hud__tag--right">
          <span className="cine-hud__rec">REC</span>
          {timecode}
        </span>
      </div>

      <span className="cine-hud__side cine-hud__side--left">AURORA OBSERVATION DECK</span>
      <span className="cine-hud__side cine-hud__side--right">TRANS 001 / 2026</span>

      <div className="cine-hud__bottom">
        <div className="cine-hud__progress">
          <span
            className="cine-hud__progress-fill"
            style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
          />
          <span
            className="cine-hud__progress-tick"
            style={{ left: `${Math.min(100, Math.max(0, progress))}%` }}
          />
        </div>
        <div className="cine-hud__meta">
          <span className="cine-hud__stage">{stage}</span>
          <span className="cine-hud__pct">{String(Math.round(progress)).padStart(3, "0")}%</span>
        </div>
      </div>
    </div>
  );
}
