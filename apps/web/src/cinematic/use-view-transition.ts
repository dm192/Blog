import { useEffect, useState } from "react";

/** `document.startViewTransition` support, evaluated lazily on the client. */
export function viewTransitionsSupported(): boolean {
  if (typeof document === "undefined") return false;
  const candidate = document as Document & { startViewTransition?: unknown };
  return typeof candidate.startViewTransition === "function";
}

export function useViewTransitionSupport(): boolean {
  const [supported, setSupported] = useState<boolean>(viewTransitionsSupported);
  useEffect(() => {
    setSupported(viewTransitionsSupported());
  }, []);
  return supported;
}
