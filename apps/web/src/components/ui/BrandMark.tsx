import { cn } from "../../lib/format";

interface BrandMarkProps {
  size?: number;
  className?: string;
  glow?: boolean;
}

/** The house-with-an-arch glyph drawn from the site's own wordmark. */
export function BrandMark({ size = 34, className, glow = false }: BrandMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={cn("brand-mark", glow && "brand-mark--glow", className)}
    >
      <defs>
        <linearGradient id="malsa-brand-gradient" x1="12" y1="10" x2="54" y2="58" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FBC0F2" />
          <stop offset="0.48" stopColor="#D79BF7" />
          <stop offset="1" stopColor="#96A6FF" />
        </linearGradient>
      </defs>
      <path
        d="M16 30.5 32 15l16 15.5V48a2 2 0 0 1-2 2H38V38.5a2 2 0 0 0-2-2h-8a2 2 0 0 0-2 2V50H18a2 2 0 0 1-2-2V30.5Z"
        stroke="url(#malsa-brand-gradient)"
        strokeWidth="2.7"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}
