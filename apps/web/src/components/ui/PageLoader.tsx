import { BrandMark } from "./BrandMark";

/** HUD-style loading screen shared by lazy routes and admin data states. */
export function PageLoader({ label = "正在整理小窝…" }: { label?: string }) {
  return (
    <div className="scene-loader" role="status" aria-live="polite">
      <span className="scene-loader__ring" aria-hidden />
      <span className="scene-loader__ring scene-loader__ring--inner" aria-hidden />
      <span className="scene-loader__mark">
        <BrandMark size={40} glow />
      </span>
      <span className="scene-loader__label">{label}</span>
      <span className="scene-loader__hint">MALSA // LOADING SCENE</span>
    </div>
  );
}
