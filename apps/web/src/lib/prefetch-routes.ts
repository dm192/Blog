/**
 * Warm the code-split public route modules. Safe to call repeatedly: dynamic
 * imports are cached by the browser and by Vite.
 */
const loaders: Array<() => Promise<unknown>> = [
  () => import("../pages/PostListPage"),
  () => import("../pages/PostDetailPage"),
  () => import("../pages/ArchivePage"),
  () => import("../pages/TagsPage"),
  () => import("../pages/AboutPage"),
  () => import("../pages/GuestbookPage"),
  () => import("../pages/NotFoundPage"),
];

let publicPreload: Promise<unknown> | null = null;

export function preloadPublicRoutes(): Promise<unknown> {
  if (!publicPreload) {
    publicPreload = Promise.allSettled(
      loaders.map((load) => load().catch(() => undefined)),
    );
  }
  return publicPreload;
}

function cleanPath(pathname: string): string {
  const clean = pathname.split("?")[0]?.split("#")[0] ?? "/";
  return clean.replace(/\/+$/, "") || "/";
}

/** Prefetch the module for a link that the pointer is about to activate. */
export function preloadRouteForPath(pathname: string): void {
  const path = cleanPath(pathname);
  let load: (() => Promise<unknown>) | null = null;
  if (path === "/posts") load = () => import("../pages/PostListPage");
  else if (path.startsWith("/posts/")) load = () => import("../pages/PostDetailPage");
  else if (path === "/archive") load = () => import("../pages/ArchivePage");
  else if (path === "/tags") load = () => import("../pages/TagsPage");
  else if (path === "/about") load = () => import("../pages/AboutPage");
  else if (path === "/guestbook") load = () => import("../pages/GuestbookPage");
  if (load) void load().catch(() => undefined);
}
