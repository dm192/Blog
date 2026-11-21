import {
  BorderBeam,
  Button,
  DeyloomIcons,
  Marquee,
  NumberFlow,
  Skeleton,
  SpotlightCard,
} from "@deyloom/react";
import { DEFAULT_SITE_SETTINGS, type PostSummary, type SiteStats, type TagWithCount } from "@malsa/shared";
import { useRef } from "react";
import { CinematicLink, useCinematicNavigation } from "../cinematic/CinematicLink";
import { useHeroParallax } from "../cinematic/useHeroParallax";
import { usePointerTilt } from "../cinematic/usePointerTilt";
import { SplitText } from "../cinematic/SplitText";
import { BrandMark } from "../components/ui/BrandMark";
import { EmptyState, ErrorState } from "../components/ui/EmptyState";
import { HomeSkeleton } from "../components/ui/HomeSkeleton";
import { PostCard } from "../components/ui/PostCard";
import { PostCover } from "../components/ui/PostCover";
import { Reveal } from "../components/ui/Reveal";
import { SectionHeading } from "../components/ui/SectionHeading";
import { TagChip } from "../components/ui/TagChip";
import { cn, formatDate, readingLabel } from "../lib/format";
import { usePosts, useSite, useTags } from "../lib/hooks";
import { usePageMeta } from "../lib/meta";

function HeroArt({ featured, stats }: { featured?: PostSummary; stats?: SiteStats }) {
  return (
    <div className="hero-art" aria-hidden="true">
      <div className="hero-orb">
        <span className="hero-orb__ring hero-orb__ring--a" />
        <span className="hero-orb__ring hero-orb__ring--b" />
        <span className="hero-orb__ring hero-orb__ring--c" />
        <span className="hero-orb__core" />
        <span className="hero-orb__spark hero-orb__spark--1" />
        <span className="hero-orb__spark hero-orb__spark--2" />
        <span className="hero-orb__spark hero-orb__spark--3" />
      </div>
      <div className="hero-float hero-float--latest">
        <span className="hero-float__kicker">LATEST NOTE</span>
        <span className="hero-float__title">{featured?.title ?? "第一篇文章正在路上"}</span>
        <span className="hero-float__meta">
          {featured ? `${formatDate(featured.publishedAt, "short")} · ${readingLabel(featured.readingMinutes)}` : "敬请期待"}
        </span>
      </div>
      <div className="hero-float hero-float--likes">
        <span className="hero-float__kicker">LITTLE HEARTS</span>
        <span className="hero-float__number">
          <NumberFlow value={stats?.likes ?? 0} locale="zh-CN" />
        </span>
        <span className="hero-float__meta">被喜欢的次数</span>
      </div>
      <div className="hero-float hero-float--glyph">
        <BrandMark size={26} glow />
      </div>
    </div>
  );
}

function LatestSkeleton() {
  return (
    <div className="bento" aria-busy="true">
      {[0, 1, 2, 3].map((item) => (
        <div className={cn("bento__cell", item === 0 && "bento__cell--wide")} key={item}>
          <div className="post-card post-card--bento post-card--skeleton">
            <Skeleton variant="rect" height={item === 0 ? 260 : 180} />
            <div className="post-card__body">
              <Skeleton variant="text" width="40%" height={12} />
              <Skeleton variant="text" lines={2} height={16} />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export default function HomePage() {
  const { enabled: cinematicTransitions } = useCinematicNavigation();
  const heroRef = useRef<HTMLElement>(null);
  useHeroParallax(heroRef);
  usePointerTilt(heroRef);
  const { data: site, isLoading: siteLoading, error: siteError, refetch } = useSite();
  const { data: postsPage, isLoading: postsLoading } = usePosts({ pageSize: 7 });
  const { data: tags } = useTags();
  const settings = site?.settings ?? DEFAULT_SITE_SETTINGS;
  const stats = site?.stats;
  const posts = postsPage?.data ?? [];
  const featured = posts.find((post) => post.featured) ?? posts[0];
  const rest = posts.filter((post) => post.id !== featured?.id).slice(0, 6);
  const marqueeTags: TagWithCount[] = tags ?? [];

  usePageMeta({
    title: `${settings.siteTitle} · ${settings.authorName} 的个人博客`,
    description: settings.siteDescription,
  });

  if (siteError) {
    return (
      <div className="home">
        <ErrorState
          title="小窝暂时没有点亮"
          message="后端接口没有响应。确认 API 已经启动后再试试。"
          action={<Button onClick={() => void refetch()}>重新点亮</Button>}
        />
      </div>
    );
  }

  if (siteLoading && !site) {
    return <HomeSkeleton />;
  }

  return (
    <div className="home">
      <section className="hero" ref={heroRef}>
        <div className="hero__copy">
          <span className="hero__kicker">
            <span className="hero__kicker-dot" aria-hidden />
            {settings.heroKicker}
          </span>
          <h1 className="hero__title gradient-text" aria-label={settings.siteTitle}>
            <SplitText text={settings.siteTitle} />
          </h1>
          <p className="hero__subtitle">{settings.siteTagline}</p>
          <div className="hero__actions">
            <CinematicLink to="/posts" className="cta cta--primary">
              <span>开始阅读</span>
              <DeyloomIcons.ArrowRightIcon />
            </CinematicLink>
            <CinematicLink to="/archive" className="cta cta--ghost">
              时间归档
            </CinematicLink>
            <CinematicLink to="/about" className="cta cta--ghost">
              关于我
            </CinematicLink>
          </div>
          <dl className="hero__facts">
            <div>
              <dt>文章</dt>
              <dd>{stats ? <NumberFlow value={stats.posts} locale="zh-CN" /> : "—"}</dd>
            </div>
            <div>
              <dt>字数</dt>
              <dd>{stats ? <NumberFlow value={stats.words} locale="zh-CN" /> : "—"}</dd>
            </div>
            <div>
              <dt>标签</dt>
              <dd>{stats ? <NumberFlow value={stats.tags} locale="zh-CN" /> : "—"}</dd>
            </div>
          </dl>
        </div>
        <div className="hero-art-shell">
          <HeroArt featured={featured} stats={stats} />
        </div>
      </section>

      {marqueeTags.length > 0 ? (
        <section className="marquee-strip" aria-label="标签滚动">
          <Marquee speed={36} fade pauseOnHover>
            {marqueeTags.map((tag) => (
              <span className="marquee-strip__item" key={tag.id}>
                <span className="marquee-strip__star" aria-hidden>
                  ✦
                </span>
                <CinematicLink to={`/posts?tag=${encodeURIComponent(tag.slug)}`} viewTransition={false}>
                  {tag.name}
                </CinematicLink>
                <span className="marquee-strip__count">{tag.count}</span>
              </span>
            ))}
          </Marquee>
        </section>
      ) : null}

      <section className="section featured-section">
        <Reveal variant="wipe">
          <SectionHeading
            kicker="PINNED NOTE"
            title="置顶的那一篇"
            description="如果只读一篇，我希望是它。"
            action={
              <CinematicLink to="/posts" className="text-link">
                全部文章 <DeyloomIcons.ArrowRightIcon />
              </CinematicLink>
            }
          />
        </Reveal>
        {postsLoading ? (
          <div className="featured-skeleton" aria-busy="true">
            <Skeleton variant="rect" height={320} />
          </div>
        ) : featured ? (
          <Reveal>
            <BorderBeam duration={10} size={24} className="featured-beam">
              <SpotlightCard radius={420} className="featured-card">
                <CinematicLink
                  to={`/posts/${encodeURIComponent(featured.slug)}`}
                  className="featured-card__link"
                >
                  <PostCover
                    tone={featured.coverTone}
                    imageUrl={featured.coverUrl || undefined}
                    variant="hero"
                    className="featured-card__cover"
                    transitionName={cinematicTransitions ? `post-cover-${featured.id}` : undefined}
                  />
                  <div className="featured-card__body">
                    <span className="kicker">FEATURED · 置顶</span>
                    <h3 className="featured-card__title">{featured.title}</h3>
                    <p className="featured-card__summary">{featured.summary}</p>
                    <div className="featured-card__meta">
                      <span>{formatDate(featured.publishedAt)}</span>
                      <span className="post-card__sep" aria-hidden />
                      <span>{readingLabel(featured.readingMinutes)}</span>
                      <span className="post-card__sep" aria-hidden />
                      <span>{featured.views} 次阅读</span>
                    </div>
                    <div className="featured-card__tags">
                      {featured.tags.map((tag) => (
                        <TagChip key={tag.id} name={tag.name} slug={tag.slug} size="sm" as="span" />
                      ))}
                    </div>
                    <span className="featured-card__cta">
                      继续阅读 <DeyloomIcons.ArrowRightIcon />
                    </span>
                  </div>
                </CinematicLink>
              </SpotlightCard>
            </BorderBeam>
          </Reveal>
        ) : (
          <EmptyState title="还没有文章" description="去后台写下第一篇吧。" />
        )}
      </section>

      <section className="section latest-section">
        <Reveal variant="wipe">
          <SectionHeading
            kicker="FRESH FROM THE NEST"
            title="最近写下的"
            description="一些关于代码、设计与生活的小记录。"
          />
        </Reveal>
        {postsLoading ? (
          <LatestSkeleton />
        ) : rest.length > 0 ? (
          <div className="bento">
            {rest.map((post, index) => (
              <Reveal
                key={post.id}
                delay={index * 0.04}
                className={cn("bento__cell", index === 0 && "bento__cell--wide")}
              >
                <PostCard post={post} variant="bento" showSummary={index === 0} />
              </Reveal>
            ))}
          </div>
        ) : (
          <EmptyState
            title="这里还很安静"
            description="等第一篇非置顶文章出现时，这里会热闹起来。"
            action={
              <Button asChild variant="soft">
                <CinematicLink to="/posts">浏览全部文章</CinematicLink>
              </Button>
            }
          />
        )}
      </section>

      {stats ? (
        <Reveal>
          <section className="stats-strip" aria-label="小窝统计">
            <div className="stat">
              <span className="stat__value">
                <NumberFlow value={stats.posts} locale="zh-CN" />
              </span>
              <span className="stat__label">篇文章</span>
              <span className="stat__hint">慢慢写，慢慢长</span>
            </div>
            <div className="stat">
              <span className="stat__value">
                <NumberFlow value={stats.words} locale="zh-CN" />
              </span>
              <span className="stat__label">个字</span>
              <span className="stat__hint">所有认真敲下的字</span>
            </div>
            <div className="stat">
              <span className="stat__value">
                <NumberFlow value={stats.views} locale="zh-CN" />
              </span>
              <span className="stat__label">次阅读</span>
              <span className="stat__hint">有人来过，真好</span>
            </div>
            <div className="stat">
              <span className="stat__value">
                <NumberFlow value={stats.likes} locale="zh-CN" />
              </span>
              <span className="stat__label">颗小红心</span>
              <span className="stat__hint">谢谢你的喜欢</span>
            </div>
          </section>
        </Reveal>
      ) : null}

      <section className="section tags-section">
        <Reveal variant="wipe">
          <SectionHeading
            kicker="TOPICS"
            title="写过的主题"
            description="沿着这些关键词，你会遇到不同侧面的我。"
            action={
              <CinematicLink to="/tags" className="text-link">
                全部标签 <DeyloomIcons.ArrowRightIcon />
              </CinematicLink>
            }
          />
        </Reveal>
        <div className="tag-cloud">
          {(tags ?? []).slice(0, 12).map((tag, index) => (
            <Reveal key={tag.id} delay={index * 0.02} className="tag-cloud__cell">
              <TagChip name={tag.name} slug={tag.slug} count={tag.count} size={index % 3 === 0 ? "lg" : "md"} />
            </Reveal>
          ))}
        </div>
      </section>

      <Reveal>
        <section className="about-strip">
          <div className="about-strip__avatar" aria-hidden>
            {settings.authorAvatarUrl ? (
              <img src={settings.authorAvatarUrl} alt="" loading="lazy" />
            ) : (
              <span>{settings.authorName.slice(0, 1)}</span>
            )}
          </div>
          <div className="about-strip__copy">
            <span className="kicker">THE PERSON BEHIND IT</span>
            <h2 className="about-strip__title">你好，我是 {settings.authorName}。</h2>
            <p>{settings.authorBio}</p>
            <p className="about-strip__location">{settings.location}</p>
            <div className="about-strip__actions">
              <CinematicLink to="/about" className="cta cta--small">
                更完整的自我介绍
              </CinematicLink>
              {settings.githubUrl ? (
                <a className="text-link" href={settings.githubUrl} target="_blank" rel="noreferrer">
                  GitHub <DeyloomIcons.ArrowRightIcon />
                </a>
              ) : null}
            </div>
          </div>
          <div className="about-strip__deco" aria-hidden>
            <BrandMark size={120} />
          </div>
        </section>
      </Reveal>

      {siteLoading ? <span className="sr-only">正在加载站点信息</span> : null}
    </div>
  );
}
