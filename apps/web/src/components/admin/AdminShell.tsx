import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Button,
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
  DeyloomIcons,
  IconButton,
  toast,
} from "@deyloom/react";
import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { DEFAULT_SITE_SETTINGS } from "@malsa/shared";
import { useAdminStats, useLogout, useMe, useSite } from "../../lib/hooks";
import { BrandMark } from "../ui/BrandMark";
import { ThemeToggle } from "../ui/ThemeToggle";
import { AdminBreadcrumbs } from "./AdminBreadcrumbs";

function PowerIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 3v8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M17.5 6.2a8 8 0 1 1-11 0" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function MenuIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 7h16M4 12h16M4 17h10" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

const NAV = [
  { to: "/admin", end: true, label: "概览", glyph: "✳" },
  { to: "/admin/posts", label: "文章", glyph: "▤", badge: "drafts" as const },
  { to: "/admin/comments", label: "评论", glyph: "✦", badge: "pending" as const },
  { to: "/admin/guestbook", label: "留言板", glyph: "✉" },
  { to: "/admin/tags", label: "标签", glyph: "◇" },
  { to: "/admin/settings", label: "设置", glyph: "⚙" },
];

function AdminNavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const { data: stats } = useAdminStats();
  const badgeCount = (key: "drafts" | "pending") =>
    key === "drafts" ? stats?.totals.drafts ?? 0 : stats?.totals.pendingComments ?? 0;

  return (
    <nav className="admin-nav" aria-label="后台导航">
      {NAV.map((item) => {
        const count = item.badge ? badgeCount(item.badge) : 0;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onNavigate}
            className={({ isActive }) => `admin-nav__link${isActive ? " is-active" : ""}`}
          >
            <span className="admin-nav__glyph" aria-hidden>
              {item.glyph}
            </span>
            <span className="admin-nav__label">{item.label}</span>
            {count > 0 ? (
              <span className="admin-nav__badge" aria-label={`${count} 条待处理`}>
                {count > 99 ? "99+" : count}
              </span>
            ) : null}
          </NavLink>
        );
      })}
    </nav>
  );
}

function AdminUserBlock({ compact = false }: { compact?: boolean }) {
  const { data: user } = useMe();
  return (
    <Link
      to="/account"
      className={`admin-user${compact ? " admin-user--compact" : ""}`}
      title="账户设置"
    >
      <Avatar size="xs">
        {user?.avatarUrl ? <AvatarImage src={user.avatarUrl} alt="" /> : null}
        <AvatarFallback name={user?.displayName ?? "管理员"} />
      </Avatar>
      <span className="admin-user__name">{user?.displayName ?? "管理员"}</span>
    </Link>
  );
}

export function AdminShell() {
  const { data: site } = useSite();
  const settings = site?.settings ?? DEFAULT_SITE_SETTINGS;
  const logout = useLogout();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  const onLogout = () => {
    logout.mutate(undefined, {
      onSuccess: () => {
        toast({ title: "已退出登录", variant: "success" });
        window.location.href = "/login";
      },
    });
  };

  return (
    <div className="admin-shell">
      <aside className="admin-side">
        <Link to="/admin" className="admin-brand" aria-label="控制台首页">
          <BrandMark size={26} />
          <span className="admin-brand__text">
            <span className="admin-brand__name">{settings.siteTitle}</span>
            <span className="admin-brand__sub">控制台</span>
          </span>
        </Link>

        <AdminNavLinks />

        <div className="admin-side__foot">
          <AdminUserBlock />
          <div className="admin-side__actions">
            <ThemeToggle />
            <IconButton label="退出登录" variant="ghost" size="sm" onClick={onLogout}>
              <PowerIcon />
            </IconButton>
          </div>
        </div>
      </aside>

      <div className="admin-main">
        <header className="admin-topbar">
          <div className="admin-topbar__left">
            <IconButton
              label="打开后台导航"
              variant="ghost"
              size="sm"
              className="admin-topbar__menu"
              onClick={() => setMenuOpen(true)}
            >
              <MenuIcon />
            </IconButton>
            <Link to="/" className="admin-topbar__back">
              <span aria-hidden>←</span> 返回小窝
            </Link>
            <AdminBreadcrumbs pathname={location.pathname} />
          </div>
          <div className="admin-topbar__right">
            <Button asChild variant="ghost" size="sm">
              <Link to="/">查看前台</Link>
            </Button>
            <Button asChild variant="solid" size="sm" startIcon={<DeyloomIcons.PlusIcon />}>
              <Link to="/admin/posts/new">新建文章</Link>
            </Button>
          </div>
        </header>
        <main className="admin-content">
          <Outlet />
        </main>
      </div>

      <Drawer open={menuOpen} onOpenChange={setMenuOpen}>
        <DrawerContent side="left" className="admin-drawer">
          <DrawerTitle>后台导航</DrawerTitle>
          <DrawerDescription className="dl-visually-hidden">
            在文章、评论、留言板、标签与设置之间切换
          </DrawerDescription>
          <div className="admin-drawer__brand">
            <BrandMark size={28} />
            <span>{settings.siteTitle}</span>
          </div>
          <AdminNavLinks onNavigate={() => setMenuOpen(false)} />
          <div className="admin-drawer__foot">
            <AdminUserBlock compact />
            <div className="admin-side__actions">
              <ThemeToggle />
              <IconButton label="退出登录" variant="ghost" size="sm" onClick={onLogout}>
                <PowerIcon />
              </IconButton>
            </div>
          </div>
          <DrawerClose asChild>
            <IconButton label="关闭导航" variant="ghost" size="sm" className="drawer-close">
              <DeyloomIcons.XIcon />
            </IconButton>
          </DrawerClose>
        </DrawerContent>
      </Drawer>
    </div>
  );
}
