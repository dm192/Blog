import { BrandMark } from "./BrandMark";

/** Minimal boot veil shown while the data router loads the first route module. */
export function BootFallback() {
  return (
    <div className="boot-fallback" role="status" aria-live="polite">
      <span className="boot-fallback__mark">
        <BrandMark size={38} glow />
      </span>
      <span className="boot-fallback__label">BOOTING LITTLE NEST</span>
      <span className="boot-fallback__line" aria-hidden />
    </div>
  );
}
