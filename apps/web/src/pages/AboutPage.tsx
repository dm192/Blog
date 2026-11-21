import { Card, DeyloomIcons, NumberFlow } from "@deyloom/react";
import { DEFAULT_SITE_SETTINGS } from "@malsa/shared";
import { CinematicLink } from "../cinematic/CinematicLink";
import { BrandMark } from "../components/ui/BrandMark";
import { SectionHeading } from "../components/ui/SectionHeading";
import { Reveal } from "../components/ui/Reveal";
import { useSite } from "../lib/hooks";
import { usePageMeta } from "../lib/meta";

const FOCUS = [
  {
    title: "前端与动效",
    text: "组件、动效、状态与性能。把「跟手」这种模糊的感觉，拆成可以复用的代码。",
    tag: "01",
  },
  {
    title: "设计与界面",
    text: "颜色、层级、呼吸感。一个界面除了能用，还应该让人愿意多停留一会儿。",
    tag: "02",
  },
  {
    title: "生活与随笔",
    text: "散步、阅读、深夜的咖啡。技术之外的碎片，也值得被认真记录。",
    tag: "03",
  },
];

const STACK = ["React 19", "TypeScript", "Vite", "DeyloomUI", "Fastify", "node:sqlite", "CSS"];

export default function AboutPage() {
  const { data: site } = useSite();
  const settings = site?.settings ?? DEFAULT_SITE_SETTINGS;
  const stats = site?.stats;
  const initial = settings.authorName.slice(0, 1);

  usePageMeta({
    title: `关于 · ${settings.siteTitle}`,
    description: settings.authorBio,
  });

  return (
    <div className="about-page">
      <section className="about-hero">
        <div className="about-hero__avatar" aria-hidden>
          {settings.authorAvatarUrl ? (
            <img src={settings.authorAvatarUrl} alt="" />
          ) : (
            <span>{initial}</span>
          )}
          <span className="about-hero__avatar-ring" />
        </div>
        <div className="about-hero__copy">
          <span className="kicker">ABOUT THIS LITTLE NEST</span>
          <h1 className="about-hero__title gradient-text">关于这间小窝</h1>
          <p className="about-hero__lead">{settings.authorBio}</p>
          <div className="about-hero__meta">
            <span>{settings.authorName}</span>
            <span className="article__meta-sep" aria-hidden />
            <span>{settings.location}</span>
            {stats ? (
              <>
                <span className="article__meta-sep" aria-hidden />
                <span>
                  <NumberFlow value={stats.posts} locale="zh-CN" /> 篇文章
                </span>
              </>
            ) : null}
          </div>
          <div className="about-hero__actions">
            {settings.githubUrl ? (
              <a className="cta cta--ghost" href={settings.githubUrl} target="_blank" rel="noreferrer">
                GitHub <DeyloomIcons.ArrowRightIcon />
              </a>
            ) : null}
            {settings.email ? (
              <a className="cta cta--ghost" href={`mailto:${settings.email}`}>
                写封邮件
              </a>
            ) : null}
            <a className="cta cta--ghost" href="/rss.xml" target="_blank" rel="noreferrer">
              RSS 订阅
            </a>
          </div>
        </div>
        <div className="about-hero__deco" aria-hidden>
          <BrandMark size={180} />
        </div>
      </section>

      <section className="section">
        <SectionHeading kicker="WHAT I WRITE" title="这里会写什么" description="三种不同的心情，共用同一间屋子。" />
        <div className="about-focus">
          {FOCUS.map((item, index) => (
            <Reveal key={item.tag} delay={index * 0.06}>
              <Card elevation={2} className="about-focus__card">
                <span className="about-focus__tag">{item.tag}</span>
                <h3 className="about-focus__title">{item.title}</h3>
                <p className="about-focus__text">{item.text}</p>
              </Card>
            </Reveal>
          ))}
        </div>
      </section>

      <section className="section">
        <SectionHeading
          kicker="HOW IT IS BUILT"
          title="这座小窝是怎么搭的"
          description="前后端分离：前端用 DeyloomUI 写界面，后端用 Fastify + SQLite 守数据。"
        />
        <div className="about-stack">
          {STACK.map((item) => (
            <span className="about-stack__item" key={item}>
              {item}
            </span>
          ))}
        </div>
        <div className="about-links">
          <Card elevation={1} className="about-link-card">
            <span className="kicker">READ</span>
            <h3>从第一篇文章开始</h3>
            <p>按时间或标签，找到一篇和你此刻心情相符的文字。</p>
            <CinematicLink to="/posts" className="text-link">
              全部文章 <DeyloomIcons.ArrowRightIcon />
            </CinematicLink>
          </Card>
          <Card elevation={1} className="about-link-card">
            <span className="kicker">CONTACT</span>
            <h3>说点什么</h3>
            <p>文章底部都可以留言。也欢迎通过 GitHub 找到我。</p>
            {settings.email ? (
              <a className="text-link" href={`mailto:${settings.email}`}>
                {settings.email} <DeyloomIcons.ArrowRightIcon />
              </a>
            ) : (
              <CinematicLink to="/posts" className="text-link">
                去读文章 <DeyloomIcons.ArrowRightIcon />
              </CinematicLink>
            )}
          </Card>
        </div>
      </section>

      <div className="about-page__foot">
        <span className="about-page__signature">— {settings.authorName}</span>
      </div>
    </div>
  );
}
