import { DEFAULT_SITE_SETTINGS } from "@malsa/shared";
import { DeyloomIcons, NumberFlow, Skeleton } from "@deyloom/react";
import { CinematicLink } from "../cinematic/CinematicLink";
import { ErrorState } from "../components/ui/EmptyState";
import { Reveal } from "../components/ui/Reveal";
import { formatDate } from "../lib/format";
import { useArchive, useSite } from "../lib/hooks";
import { usePageMeta } from "../lib/meta";

export default function ArchivePage() {
  const { data: site } = useSite();
  const { data: archive, isLoading, error } = useArchive();
  const settings = site?.settings;
  const total = (archive ?? []).reduce((sum, year) => sum + year.count, 0);

  usePageMeta({
    title: `时间归档 · ${settings?.siteTitle ?? DEFAULT_SITE_SETTINGS.siteTitle}`,
    description: "按年份和月份整理的全部文章。",
  });

  return (
    <div className="archive-page">
      <header className="page-header">
        <span className="kicker">TIMELINE</span>
        <h1 className="page-header__title gradient-text">时间归档</h1>
        <p className="page-header__desc">写作是一条长长的线，按时间摊开它。</p>
        <div className="page-header__meta">
          {archive ? (
            <>
              <span>
                共 <strong>{total}</strong> 篇
              </span>
              <span className="page-header__meta-sep" aria-hidden />
              <span>
                {archive.length} 个年份 · {archive.reduce((sum, year) => sum + year.months.length, 0)} 个月份
              </span>
            </>
          ) : null}
        </div>
      </header>

      {error ? (
        <ErrorState title="时间线暂时断了" message={error instanceof Error ? error.message : undefined} />
      ) : isLoading ? (
        <div className="archive" aria-busy="true">
          {[0, 1, 2].map((item) => (
            <div className="archive-year" key={item}>
              <Skeleton variant="text" width={120} height={32} />
              <Skeleton variant="rect" height={140} />
            </div>
          ))}
        </div>
      ) : (
        <div className="archive">
          {(archive ?? []).map((year, yearIndex) => (
            <Reveal className="archive-year" key={year.year} delay={yearIndex * 0.04}>
              <header className="archive-year__head">
                <h2 className="archive-year__year">{year.year}</h2>
                <span className="archive-year__count">
                  <NumberFlow value={year.count} locale="zh-CN" /> 篇
                </span>
              </header>
              <div className="archive-year__months">
                {year.months.map((month) => (
                  <div className="archive-month" key={`${year.year}-${month.month}`}>
                    <h3 className="archive-month__title">
                      {String(month.month).padStart(2, "0")} 月
                      <span>{month.count}</span>
                    </h3>
                    <ul className="archive-month__list">
                      {month.posts.map((post) => (
                        <li key={post.slug}>
                          <CinematicLink
                            to={`/posts/${encodeURIComponent(post.slug)}`}
                            className="archive-item"
                          >
                            <time className="archive-item__date" dateTime={post.publishedAt ?? undefined}>
                              {formatDate(post.publishedAt, "short")}
                            </time>
                            <span className="archive-item__title">{post.title}</span>
                            <span className="archive-item__arrow" aria-hidden>
                              <DeyloomIcons.ArrowRightIcon />
                            </span>
                          </CinematicLink>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </Reveal>
          ))}
          {(archive ?? []).length === 0 ? (
            <p className="archive__empty">时间线还是空的，等第一篇文章入住。</p>
          ) : null}
        </div>
      )}

      <div className="archive-page__foot">
        <CinematicLink to="/posts" className="cta cta--ghost">
          按分类浏览
        </CinematicLink>
        <CinematicLink to="/tags" className="cta cta--ghost">
          去标签索引
        </CinematicLink>
      </div>
    </div>
  );
}
