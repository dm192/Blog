import { DEFAULT_SITE_SETTINGS } from "@malsa/shared";
import { CinematicLink } from "../../cinematic/CinematicLink";
import { MotionControl } from "../../cinematic/MotionControl";
import { useSite } from "../../lib/hooks";
import { BrandMark } from "../ui/BrandMark";

export function SiteFooter() {
  const { data: site } = useSite();
  const settings = site?.settings;
  const year = new Date().getFullYear();

  return (
    <footer className="site-footer">
      <div className="site-footer__inner">
        <div className="site-footer__lead">
          <div className="site-footer__mark">
            <BrandMark size={40} glow />
            <span className="footer-wordmark">{settings?.siteTitle ?? DEFAULT_SITE_SETTINGS.siteTitle}</span>
          </div>
          <p className="site-footer__note">
            {settings?.footerNote ?? "愿每一次敲击，都落进温柔的光里。"}
          </p>
          <div className="site-footer__socials">
            {settings?.githubUrl ? (
              <a href={settings.githubUrl} target="_blank" rel="noreferrer">
                GitHub
              </a>
            ) : null}
            {settings?.email ? <a href={`mailto:${settings.email}`}>Email</a> : null}
            <a href="/rss.xml" target="_blank" rel="noreferrer">
              RSS
            </a>
          </div>
        </div>

        <div className="site-footer__cols">
          <div className="site-footer__col">
            <h4>探索</h4>
            <CinematicLink to="/posts">全部文章</CinematicLink>
            <CinematicLink to="/archive">时间归档</CinematicLink>
            <CinematicLink to="/tags">标签索引</CinematicLink>
            <CinematicLink to="/guestbook">留言板</CinematicLink>
            <CinematicLink to="/about">关于小窝</CinematicLink>
          </div>
          <div className="site-footer__col">
            <h4>订阅</h4>
            <a href="/rss.xml" target="_blank" rel="noreferrer">
              RSS Feed
            </a>
            <a href="/sitemap.xml" target="_blank" rel="noreferrer">
              Sitemap
            </a>
            <CinematicLink to="/admin" viewTransition={false}>
              写作后台
            </CinematicLink>
          </div>
          <div className="site-footer__col site-footer__col--wide">
            <h4>关于</h4>
            <p>
              这里是 {settings?.authorName ?? DEFAULT_SITE_SETTINGS.authorName} 的个人角落：记录前端、设计与生活里那些值得被留下的瞬间。
            </p>
            <p className="site-footer__meta-line">{settings?.location ?? "地球 · 某处"}</p>
          </div>
        </div>
      </div>

      <div className="site-footer__motion">
        <MotionControl />
      </div>

      <div className="site-footer__bottom">
        <span>
          © {year} {settings?.authorName ?? DEFAULT_SITE_SETTINGS.authorName} · 保留所有温柔
        </span>
        <span className="site-footer__credits">
          Built with{" "}
          <a href="https://github.com/dm192/DeyloomUI" target="_blank" rel="noreferrer">
            DeyloomUI
          </a>{" "}
          · Fastify · SQLite
        </span>
      </div>
    </footer>
  );
}
