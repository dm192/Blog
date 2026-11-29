import type { ComponentType } from "react";
import { createBrowserRouter, Navigate } from "react-router-dom";
import { AdminShell } from "./components/admin/AdminShell";
import { AdminSettingsLayout } from "./pages/admin/settings/AdminSettingsLayout";
import { RequireAdmin } from "./components/admin/RequireAdmin";
import { SiteLayout } from "./components/layout/SiteLayout";
import { BootFallback } from "./components/ui/BootFallback";
import HomePage from "./pages/HomePage";

type PageModule = { default: ComponentType };

/**
 * Data-router route with a lazily loaded page module. The router waits for the
 * module before committing the navigation, which keeps View Transitions from
 * snapshotting a Suspense fallback.
 */
function lazyPage(load: () => Promise<PageModule>) {
  return async () => ({ Component: (await load()).default });
}

export const router = createBrowserRouter([
  {
    element: <SiteLayout />,
    HydrateFallback: BootFallback,
    children: [
      { index: true, element: <HomePage /> },
      { path: "posts", lazy: lazyPage(() => import("./pages/PostListPage")) },
      { path: "posts/:slug", lazy: lazyPage(() => import("./pages/PostDetailPage")) },
      { path: "archive", lazy: lazyPage(() => import("./pages/ArchivePage")) },
      { path: "tags", lazy: lazyPage(() => import("./pages/TagsPage")) },
      { path: "about", lazy: lazyPage(() => import("./pages/AboutPage")) },
      { path: "guestbook", lazy: lazyPage(() => import("./pages/GuestbookPage")) },
      { path: "account", lazy: lazyPage(() => import("./pages/AccountPage")) },
      { path: "*", lazy: lazyPage(() => import("./pages/NotFoundPage")) },
    ],
  },
  {
    path: "/login",
    HydrateFallback: BootFallback,
    lazy: lazyPage(() => import("./pages/LoginPage")),
  },
  {
    path: "/setup",
    HydrateFallback: BootFallback,
    lazy: lazyPage(() => import("./pages/SetupPage")),
  },
  {
    path: "/admin/login",
    element: <Navigate to="/login?returnTo=/admin" replace />,
  },
  {
    path: "/admin",
    element: (
      <RequireAdmin>
        <AdminShell />
      </RequireAdmin>
    ),
    HydrateFallback: BootFallback,
    children: [
      { index: true, lazy: lazyPage(() => import("./pages/admin/DashboardPage")) },
      { path: "posts", lazy: lazyPage(() => import("./pages/admin/AdminPostsPage")) },
      { path: "posts/new", lazy: lazyPage(() => import("./pages/admin/AdminPostEditPage")) },
      { path: "posts/:id/edit", lazy: lazyPage(() => import("./pages/admin/AdminPostEditPage")) },
      { path: "comments", lazy: lazyPage(() => import("./pages/admin/AdminCommentsPage")) },
      { path: "guestbook", lazy: lazyPage(() => import("./pages/admin/AdminGuestbookPage")) },
      { path: "tags", lazy: lazyPage(() => import("./pages/admin/AdminTagsPage")) },
      {
        path: "settings",
        element: <AdminSettingsLayout />,
        children: [
          { index: true, element: <Navigate to="/admin/settings/site" replace /> },
          { path: "site", lazy: lazyPage(() => import("./pages/admin/settings/SiteSettingsPage")) },
          { path: "brand", lazy: lazyPage(() => import("./pages/admin/settings/BrandSettingsPage")) },
          { path: "author", lazy: lazyPage(() => import("./pages/admin/settings/AuthorSettingsPage")) },
          { path: "content", lazy: lazyPage(() => import("./pages/admin/settings/ContentSettingsPage")) },
          { path: "auth", lazy: lazyPage(() => import("./pages/admin/settings/AuthSettingsPage")) },
        ],
      },
      { path: "*", lazy: lazyPage(() => import("./pages/NotFoundPage")) },
    ],
  },
]);
