import { useCallback } from "react";
import {
  Link,
  NavLink,
  type LinkProps,
  type NavLinkProps,
  type NavigateOptions,
  type To,
  useNavigate,
} from "react-router-dom";
import { preloadRouteForPath } from "../lib/prefetch-routes";
import { useMotionPreference } from "./motion-preference";
import { useViewTransitionSupport } from "./use-view-transition";

function pathOf(to: To): string | undefined {
  if (typeof to === "string") return to.split(/[?#]/)[0];
  if (typeof to === "object" && to !== null && "pathname" in to) return to.pathname ?? undefined;
  return undefined;
}

function preload(to: To): void {
  const path = pathOf(to);
  if (path) preloadRouteForPath(path);
}

/** Shared decision: should this navigation use the browser View Transition? */
export function useCinematicNavigation() {
  const { effectiveMode } = useMotionPreference();
  const supportsViewTransitions = useViewTransitionSupport();
  return {
    enabled: effectiveMode === "theatrical" && supportsViewTransitions,
    preload,
  };
}

/** Internal Link with module prefetch + a coordinated view transition. */
export function CinematicLink({
  to,
  viewTransition,
  onPointerEnter,
  onPointerDown,
  onFocus,
  ...rest
}: LinkProps) {
  const { enabled } = useCinematicNavigation();
  return (
    <Link
      to={to}
      {...rest}
      viewTransition={viewTransition ?? enabled}
      onPointerEnter={(event) => {
        preload(to);
        onPointerEnter?.(event);
      }}
      onPointerDown={(event) => {
        preload(to);
        onPointerDown?.(event);
      }}
      onFocus={(event) => {
        preload(to);
        onFocus?.(event);
      }}
    />
  );
}

/** NavLink variant used by the header and other active-aware navigation. */
export function CinematicNavLink({
  to,
  viewTransition,
  onPointerEnter,
  onPointerDown,
  onFocus,
  ...rest
}: NavLinkProps) {
  const { enabled } = useCinematicNavigation();
  return (
    <NavLink
      to={to}
      {...rest}
      viewTransition={viewTransition ?? enabled}
      onPointerEnter={(event) => {
        preload(to);
        onPointerEnter?.(event);
      }}
      onPointerDown={(event) => {
        preload(to);
        onPointerDown?.(event);
      }}
      onFocus={(event) => {
        preload(to);
        onFocus?.(event);
      }}
    />
  );
}

/** Programmatic navigation with the same view-transition decision. */
export function useCinematicNavigate() {
  const navigate = useNavigate();
  const { enabled } = useCinematicNavigation();
  return useCallback(
    (to: To, options?: NavigateOptions) => {
      preload(to);
      navigate(to, { ...options, viewTransition: options?.viewTransition ?? enabled });
    },
    [enabled, navigate],
  );
}
