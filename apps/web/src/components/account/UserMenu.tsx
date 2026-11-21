import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  DeyloomIcons,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  toast,
} from "@deyloom/react";
import { useLocation, useNavigate } from "react-router-dom";
import { CinematicLink } from "../../cinematic/CinematicLink";
import { cn } from "../../lib/format";
import { useAuthStatus, useLogout, useMe } from "../../lib/hooks";
import "../../styles/auth.css";

function UserIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="8.4" r="3.6" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="M4.8 20c.7-3.5 3.6-5.5 7.2-5.5s6.5 2 7.2 5.5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Where to come back to after logging in; falls back to home when already on an auth page. */
function loginHref(pathname: string, search: string): string {
  const authPaths = ["/login", "/setup"];
  if (authPaths.includes(pathname.replace(/\/+$/, ""))) {
    return "/login";
  }
  const current = `${pathname}${search}`;
  const relative = current.startsWith("/") && !current.startsWith("//") ? current : "/";
  return `/login?returnTo=${encodeURIComponent(relative)}`;
}

export function UserMenu({
  variant = "header",
  onNavigate,
  className,
}: {
  variant?: "header" | "drawer";
  onNavigate?: () => void;
  className?: string;
}) {
  const me = useMe();
  const { data: status } = useAuthStatus();
  const logout = useLogout();
  const navigate = useNavigate();
  const location = useLocation();
  const user = me.data;
  const needsSetup = Boolean(status?.needsSetup);

  const onLogout = () => {
    logout.mutate(undefined, {
      onSuccess: () => {
        toast({ title: "已退出登录", description: "下次见，小窝的门一直开着。", variant: "success" });
        onNavigate?.();
        navigate("/", { replace: true });
      },
      onError: (error) => {
        toast({
          title: "退出登录失败",
          description: error instanceof Error ? error.message : undefined,
          variant: "danger",
        });
      },
    });
  };

  if (variant === "drawer") {
    if (!user) {
      return (
        <div className="user-menu user-menu--drawer">
          {needsSetup ? (
            <CinematicLink to="/setup" className="user-menu__drawer-note" onClick={onNavigate}>
              <DeyloomIcons.InfoIcon />
              <span>站点尚未初始化，先完成初始化</span>
            </CinematicLink>
          ) : null}
          <CinematicLink
            to={loginHref(location.pathname, location.search)}
            className="user-menu__drawer-link"
            onClick={onNavigate}
          >
            <UserIcon />
            <span>登录</span>
            <DeyloomIcons.ArrowRightIcon />
          </CinematicLink>
        </div>
      );
    }
    return (
      <div className="user-menu user-menu--drawer">
        <CinematicLink
          to="/account"
          className="user-menu__drawer-link"
          onClick={onNavigate}
          aria-label={`账户设置：${user.displayName}`}
        >
          <Avatar size="sm">
            {user.avatarUrl ? <AvatarImage src={user.avatarUrl} alt="" /> : null}
            <AvatarFallback name={user.displayName} />
          </Avatar>
          <span className="user-menu__drawer-body">
            <span className="user-menu__drawer-name">{user.displayName}</span>
            <span className="user-menu__drawer-meta">
              {user.role === "admin" ? "管理员 · 账户设置" : "成员 · 账户设置"}
            </span>
          </span>
          <DeyloomIcons.ArrowRightIcon />
        </CinematicLink>
      </div>
    );
  }

  if (me.isLoading && !user) {
    return (
      <div className={cn("user-menu", className)}>
        <span className="user-menu__skeleton" aria-hidden="true" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className={cn("user-menu", className)}>
        <CinematicLink
          to={loginHref(location.pathname, location.search)}
          className="user-menu__login"
          aria-label={needsSetup ? "登录（站点尚未初始化）" : "登录"}
          title={needsSetup ? "站点尚未初始化，登录前需要先完成初始化" : "登录"}
        >
          <UserIcon />
          <span className="user-menu__login-label">登录</span>
        </CinematicLink>
      </div>
    );
  }

  return (
    <div className={cn("user-menu", className)}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="user-menu__trigger"
            aria-label={`打开 ${user.displayName} 的账户菜单`}
          >
            <Avatar size="sm">
              {user.avatarUrl ? <AvatarImage src={user.avatarUrl} alt="" /> : null}
              <AvatarFallback name={user.displayName} />
            </Avatar>
            <span className="user-menu__name">{user.displayName}</span>
            <DeyloomIcons.ChevronDownIcon className="user-menu__chev" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" sideOffset={8} className="user-menu__panel">
          <DropdownMenuLabel className="user-menu__label">
            <span className="user-menu__label-name">{user.displayName}</span>
            <span className="user-menu__label-role">
              {user.role === "admin" ? "管理员 · ADMIN" : "成员 · MEMBER"}
            </span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => navigate("/account")}>账户设置</DropdownMenuItem>
          {user.role === "admin" ? (
            <DropdownMenuItem onSelect={() => navigate("/admin")}>管理后台</DropdownMenuItem>
          ) : null}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="user-menu__item--danger"
            disabled={logout.isPending}
            onSelect={onLogout}
          >
            退出登录
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
