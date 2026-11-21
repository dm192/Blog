import { m } from "motion/react";
import { springs } from "@deyloom/react";
import type { ReactNode } from "react";

type RevealVariant = "fade" | "wipe";

interface RevealProps {
  children: ReactNode;
  className?: string;
  delay?: number;
  y?: number;
  variant?: RevealVariant;
}

/** Scroll-in reveal that inherits the provider's reduced-motion setting. */
export function Reveal({ children, className, delay = 0, y = 18, variant = "fade" }: RevealProps) {
  const wipe = variant === "wipe";
  return (
    <m.div
      className={className}
      initial={
        wipe
          ? { opacity: 0, clipPath: "inset(0 100% 0 0)", y: 8 }
          : { opacity: 0, y, scale: 0.995 }
      }
      whileInView={
        wipe
          ? { opacity: 1, clipPath: "inset(0 0% 0 0)", y: 0 }
          : { opacity: 1, y: 0, scale: 1 }
      }
      viewport={{ once: true, margin: "-70px" }}
      transition={{ ...springs.soft, delay }}
    >
      {children}
    </m.div>
  );
}
