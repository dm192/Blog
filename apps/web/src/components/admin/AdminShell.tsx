import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Button,
  DeyloomIcons,
  IconButton,
  toast,
} from "@deyloom/react";
import { NavLink, Outlet, Link, useLocation } from "react-router-dom";
import { useLogout, useMe } from "../../lib/hooks";
import { BrandMark } from "../ui/BrandMark";
import { ThemeToggle } from "../ui/ThemeToggle";

function PowerIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 3v8"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M17.5 6.2a8 8 0 1 1-11 0"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

const NAV = [
  { to: "/admin", end: true, label: "概览", glyph: "✳" },
  { to: "/admin/posts", label: "文章", glyph: "▤" },
  { to: "/admin/comments", label: "评论", glyph: "✦" },
  { to: "/admin/guestbook", label: "留言板", glyph: "✉" },
  { to: "/admin/tags", label: "标签", glyph: "◇" },
  { to: "/admin/settings", label: "设置", glyph: "⚙" },
];

export function AdminShell() {
  const { data: user } = useMe();
  const logout = useLogout();
  const location = useLocation();

  const onLogout = () => {
    logout.mutate(undefined, {
      onSuccess: () => {
        toast({ title: "已退出登录", variant: "success" });
        window.location.href = "/admin/login";
      },
    });
  };

  return (
    <div className="admin-shell">
      <aside className="admin-side">
        <Link to="/" className="admin-brand">
          <BrandMark size={26} />
          <span className="admin-brand__text">
            <span className="admin-brand__name">Malsa</span>
            <span className="admin-brand__sub">控制台</span>
          </span>
        </Link>

        <nav className="admin-nav" aria-label="后台导航">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => `admin-nav__link${isActive ? " is-active" : ""}`}
            >
              <span className="admin-nav__glyph" aria-hidden>
                {item.glyph}
              </span>
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="admin-side__foot">
          <div className="admin-user">
            <Avatar size="xs">
              {user?.avatarUrl ? <AvatarImage src={user.avatarUrl} alt="" /> : null}
              <AvatarFallback name={user?.displayName ?? "管理员"} />
            </Avatar>
            <span className="admin-user__name">{user?.displayName ?? "管理员"}</span>
          </div>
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
            <Link to="/" className="admin-topbar__back">
              <span aria-hidden>←</span> 返回小窝
            </Link>
            <span className="admin-topbar__path" aria-hidden>
              {location.pathname.replace("/admin", "") || "/概览"}
            </span>
          </div>
          <div className="admin-topbar__right">
            <Button asChild variant="outline" size="sm" startIcon={<DeyloomIcons.PlusIcon />}>
              <Link to="/admin/posts/new">新建文章</Link>
            </Button>
          </div>
        </header>
        <main className="admin-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
