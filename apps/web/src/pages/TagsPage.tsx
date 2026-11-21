import { DEFAULT_SITE_SETTINGS } from "@malsa/shared";
import { DeyloomIcons, Skeleton } from "@deyloom/react";
import { CinematicLink } from "../cinematic/CinematicLink";
import { EmptyState, ErrorState } from "../components/ui/EmptyState";
import { Reveal } from "../components/ui/Reveal";
import { useSite, useTags } from "../lib/hooks";
import { usePageMeta } from "../lib/meta";

export default function TagsPage() {
  const { data: site } = useSite();
  const { data: tags, isLoading, error } = useTags();
  const settings = site?.settings;
  const totalUses = (tags ?? []).reduce((sum, tag) => sum + tag.count, 0);

  usePageMeta({
    title: `标签索引 · ${settings?.siteTitle ?? DEFAULT_SITE_SETTINGS.siteTitle}`,
    description: "按标签整理的全部主题。",
  });

  return (
    <div className="tags-page">
      <header className="page-header">
        <span className="kicker">TOPIC INDEX</span>
        <h1 className="page-header__title gradient-text">标签索引</h1>
        <p className="page-header__desc">每一个标签，都是这间小窝里的一扇窗。</p>
        <div className="page-header__meta">
          <span>
            共 <strong>{tags?.length ?? 0}</strong> 个标签
          </span>
          <span className="page-header__meta-sep" aria-hidden />
          <span>被使用 {totalUses} 次</span>
        </div>
      </header>

      {error ? (
        <ErrorState title="标签暂时取不到" message={error instanceof Error ? error.message : undefined} />
      ) : isLoading ? (
        <div className="tag-index" aria-busy="true">
          {[0, 1, 2, 3, 4, 5].map((item) => (
            <div className="tag-index__item" key={item}>
              <Skeleton variant="text" width="40%" height={26} />
              <Skeleton variant="text" width="70%" height={12} />
            </div>
          ))}
        </div>
      ) : (tags ?? []).length === 0 ? (
        <EmptyState title="还没有标签" description="给文章加上标签后，这里会慢慢长出一个索引。" />
      ) : (
        <div className="tag-index">
          {(tags ?? []).map((tag, index) => (
            <Reveal key={tag.id} delay={index * 0.03} className="tag-index__item">
              <CinematicLink
                to={`/posts?tag=${encodeURIComponent(tag.slug)}`}
                className="tag-index__link"
                viewTransition={false}
              >
                <span className="tag-index__count">{String(tag.count).padStart(2, "0")}</span>
                <span className="tag-index__name"># {tag.name}</span>
                <span className="tag-index__hint">篇文章</span>
                <span className="tag-index__arrow" aria-hidden>
                  <DeyloomIcons.ArrowRightIcon />
                </span>
              </CinematicLink>
            </Reveal>
          ))}
        </div>
      )}

      <div className="tags-page__foot">
        <CinematicLink to="/archive" className="text-link">
          按时间归档 <DeyloomIcons.ArrowRightIcon />
        </CinematicLink>
        <CinematicLink to="/posts" className="text-link">
          全部文章 <DeyloomIcons.ArrowRightIcon />
        </CinematicLink>
      </div>
    </div>
  );
}
