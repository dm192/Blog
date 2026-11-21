import { DEFAULT_SITE_SETTINGS } from "@malsa/shared";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
  DeyloomIcons,
  IconButton,
} from "@deyloom/react";
import { useState } from "react";
import { CinematicLink, CinematicNavLink } from "../../cinematic/CinematicLink";
import { useSite } from "../../lib/hooks";
import { UserMenu } from "../account/UserMenu";
import { BrandMark } from "../ui/BrandMark";
import { ThemeToggle } from "../ui/ThemeToggle";

const NAV_ITEMS = [
  { to: "/posts", label: "文章" },
  { to: "/archive", label: "归档" },
  { to: "/tags", label: "标签" },
  { to: "/guestbook", label: "留言板" },
  { to: "/about", label: "关于" },
];

function GitHubIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2C6.48 2 2 6.58 2 12.23c0 4.52 2.87 8.35 6.84 9.7.5.1.68-.22.68-.49v-1.7c-2.78.62-3.37-1.37-3.37-1.37-.45-1.18-1.11-1.5-1.11-1.5-.9-.64.07-.63.07-.63 1 .07 1.53 1.05 1.53 1.05.89 1.56 2.34 1.11 2.91.85.09-.66.35-1.11.63-1.37-2.22-.26-4.55-1.14-4.55-5.07 0-1.12.39-2.03 1.03-2.75-.1-.26-.45-1.3.1-2.71 0 0 .84-.28 2.75 1.05a9.3 9.3 0 0 1 5 0c1.91-1.33 2.75-1.05 2.75-1.05.55 1.41.2 2.45.1 2.71.64.72 1.03 1.63 1.03 2.75 0 3.94-2.34 4.8-4.57 5.06.36.32.68.94.68 1.9v2.82c0 .27.18.6.69.49A10.06 10.06 0 0 0 22 12.23C22 6.58 17.52 2 12 2Z" />
    </svg>
  );
}

function MenuIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 7h16M4 12h16M4 17h10" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

export function SiteHeader({ onSearch }: { onSearch: () => void }) {
  const { data: site } = useSite();
  const settings = site?.settings;
  const title = settings?.siteTitle ?? DEFAULT_SITE_SETTINGS.siteTitle;
  const githubUrl = settings?.githubUrl;
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="site-header">
      <div className="site-header__inner">
        <CinematicLink to="/" className="brand" aria-label={`${title} · 首页`}>
          <span className="brand__mark">
            <BrandMark size={32} />
          </span>
          <span className="brand__text">
            <span className="brand__wordmark">{title}</span>
            <span className="brand__sub">{settings?.brandSubtitle ?? DEFAULT_SITE_SETTINGS.brandSubtitle}</span>
          </span>
        </CinematicLink>

        <nav className="site-nav" aria-label="主导航">
          {NAV_ITEMS.map((item) => (
            <CinematicNavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) => `site-nav__link${isActive ? " is-active" : ""}`}
            >
              {item.label}
            </CinematicNavLink>
          ))}
        </nav>

        <div className="header-actions">
          <button type="button" className="header-search" onClick={onSearch} aria-label="搜索文章">
            <DeyloomIcons.SearchIcon />
            <span className="header-search__label">搜索</span>
            <kbd className="header-search__kbd">⌘K</kbd>
          </button>
          <ThemeToggle />
          {githubUrl ? (
            <a
              className="icon-link"
              href={githubUrl}
              target="_blank"
              rel="noreferrer"
              aria-label="GitHub 主页"
            >
              <GitHubIcon />
            </a>
          ) : null}
          <UserMenu />
          <IconButton
            label="打开导航菜单"
            variant="ghost"
            size="sm"
            className="header-menu"
            onClick={() => setMenuOpen(true)}
          >
            <MenuIcon />
          </IconButton>
        </div>
      </div>

      <Drawer open={menuOpen} onOpenChange={setMenuOpen}>
        <DrawerContent side="right" className="mobile-drawer">
          <DrawerTitle>导航</DrawerTitle>
          <DrawerDescription className="dl-visually-hidden">站内页面导航</DrawerDescription>
          <nav className="mobile-nav" aria-label="移动端导航">
            {NAV_ITEMS.map((item) => (
              <CinematicNavLink
                key={item.to}
                to={item.to}
                onClick={() => setMenuOpen(false)}
                className={({ isActive }) => `mobile-nav__link${isActive ? " is-active" : ""}`}
              >
                {item.label}
                <DeyloomIcons.ArrowRightIcon />
              </CinematicNavLink>
            ))}
            <CinematicLink
              to="/admin"
              viewTransition={false}
              className="mobile-nav__link"
              onClick={() => setMenuOpen(false)}
            >
              管理后台
              <DeyloomIcons.ArrowRightIcon />
            </CinematicLink>
            <UserMenu variant="drawer" onNavigate={() => setMenuOpen(false)} />
          </nav>
          <div className="mobile-nav__footer">
            <a href="/rss.xml" className="mobile-nav__meta">
              RSS 订阅
            </a>
            {githubUrl ? (
              <a href={githubUrl} target="_blank" rel="noreferrer" className="mobile-nav__meta">
                GitHub
              </a>
            ) : null}
          </div>
          <DrawerClose asChild>
            <IconButton label="关闭导航" variant="ghost" size="sm" className="drawer-close">
              <DeyloomIcons.XIcon />
            </IconButton>
          </DrawerClose>
        </DrawerContent>
      </Drawer>
    </header>
  );
}
