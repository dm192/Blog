import { Badge, Button, Card, DeyloomIcons, NumberFlow, Skeleton } from "@deyloom/react";
import { Link } from "react-router-dom";
import { CinematicLink } from "../../cinematic/CinematicLink";
import { PageLoader } from "../../components/ui/PageLoader";
import { AdminPageHeader } from "../../components/admin/AdminPageHeader";
import { AdminQueryError } from "../../components/admin/AdminQueryError";
import { formatDate, timeAgo } from "../../lib/format";
import { useAdminStats } from "../../lib/hooks";
import { usePageMeta } from "../../lib/meta";

export default function DashboardPage() {
  const { data: stats, isLoading, error, refetch } = useAdminStats();
  usePageMeta({ title: "概览 · 控制台" });

  if (isLoading) return <PageLoader label="正在加载后台数据…" />;
  if (error) {
    return (
      <div className="admin-page">
        <AdminQueryError
          title="概览没有加载成功"
          message={error instanceof Error ? error.message : undefined}
          onRetry={() => void refetch()}
        />
      </div>
    );
  }

  const trend = stats?.viewTrend ?? [];
  const maxViews = Math.max(1, ...trend.map((point) => point.views));
  const totalTrend = trend.reduce((sum, point) => sum + point.views, 0);

  const cards = [
    { label: "文章总数", value: stats?.totals.posts ?? 0, hint: "含草稿", to: "/admin/posts" },
    { label: "草稿", value: stats?.totals.drafts ?? 0, hint: "还没见光", to: "/admin/posts?status=draft" },
    { label: "待审评论", value: stats?.totals.pendingComments ?? 0, hint: "需要你决定", to: "/admin/comments?status=pending" },
    { label: "总阅读", value: stats?.totals.views ?? 0, hint: "所有文章累计", to: "/admin/posts" },
  ];

  return (
    <div className="admin-page">
      <AdminPageHeader
        kicker="OVERVIEW"
        title="今天的小窝"
        description={
          stats?.totals.pendingComments
            ? `有 ${stats.totals.pendingComments} 条评论在等你审核。`
            : "一切安静，适合写点新东西。"
        }
        actions={
          <Button asChild variant="solid" size="md" endIcon={<DeyloomIcons.ArrowRightIcon />}>
            <Link to="/admin/posts/new">开始写一篇</Link>
          </Button>
        }
      />

      <div className="admin-stats">
        {cards.map((card) => (
          <Link className="admin-stat-card" to={card.to} key={card.label}>
            <span className="admin-stat-card__label">{card.label}</span>
            <span className="admin-stat-card__value">
              <NumberFlow value={card.value} locale="zh-CN" />
            </span>
            <span className="admin-stat-card__hint">{card.hint}</span>
          </Link>
        ))}
      </div>

      <div className="admin-grid">
        <Card elevation={1} className="admin-panel">
          <div className="admin-panel__head">
            <h2 className="admin-panel__title">近 14 天阅读</h2>
            <span className="admin-panel__meta">合计 {totalTrend} 次</span>
          </div>
          <div className="trend-chart" role="img" aria-label={`近 14 天总阅读量 ${totalTrend} 次`}>
            {trend.map((point) => (
              <div className="trend-chart__column" key={point.date}>
                <div className="trend-chart__bar-wrap">
                  <div
                    className="trend-chart__bar"
                    style={{ height: `${Math.max(4, (point.views / maxViews) * 100)}%` }}
                    title={`${point.date}: ${point.views} 次`}
                  />
                </div>
                <span className="trend-chart__label">{point.date.slice(8)}</span>
              </div>
            ))}
            {trend.length === 0 ? <Skeleton variant="rect" height={160} /> : null}
          </div>
          <p className="admin-panel__foot">
            合计 {stats?.totals.likes ?? 0} 颗小红心 · {stats?.totals.tags ?? 0} 个标签
          </p>
        </Card>

        <Card elevation={1} className="admin-panel">
          <div className="admin-panel__head">
            <h2 className="admin-panel__title">最近的留言</h2>
            <Link to="/admin/comments" className="text-link">
              全部 <DeyloomIcons.ArrowRightIcon />
            </Link>
          </div>
          <ul className="admin-recent">
            {(stats?.recentComments ?? []).map((comment) => (
              <li key={comment.id} className="admin-recent__item">
                <div className="admin-recent__head">
                  <span className="admin-recent__author">{comment.author.displayName}</span>
                  <Badge
                    size="sm"
                    variant="soft"
                    tone={comment.status === "approved" ? "success" : comment.status === "pending" ? "warning" : "neutral"}
                  >
                    {comment.status === "approved" ? "已通过" : comment.status === "pending" ? "待审核" : "已拒绝"}
                  </Badge>
                  <span className="admin-recent__time">{timeAgo(comment.createdAt)}</span>
                </div>
                <p className="admin-recent__content">{comment.content}</p>
                <span className="admin-recent__post">
                  {comment.targetType === "guestbook" ? (
                    <CinematicLink to="/guestbook">来自留言板</CinematicLink>
                  ) : comment.targetSlug ? (
                    <>
                      来自{" "}
                      <CinematicLink to={`/posts/${encodeURIComponent(comment.targetSlug)}`}>
                        《{comment.targetLabel}》
                      </CinematicLink>
                    </>
                  ) : (
                    <>来自《{comment.targetLabel}》</>
                  )}
                </span>
              </li>
            ))}
            {(stats?.recentComments ?? []).length === 0 ? (
              <li className="admin-recent__empty">还没有留言。</li>
            ) : null}
          </ul>
        </Card>
      </div>

      <div className="admin-quick">
        <Link to="/admin/posts/new" className="admin-quick__card">
          <span className="admin-quick__glyph">✎</span>
          <span>
            <strong>写一篇新文章</strong>
            <small>用 Markdown 记录此刻</small>
          </span>
        </Link>
        <Link to="/admin/comments" className="admin-quick__card">
          <span className="admin-quick__glyph">✦</span>
          <span>
            <strong>审核留言</strong>
            <small>让温柔的留言被看见</small>
          </span>
        </Link>
        <Link to="/admin/settings" className="admin-quick__card">
          <span className="admin-quick__glyph">⚙</span>
          <span>
            <strong>调整站点</strong>
            <small>标题、简介与社交链接</small>
          </span>
        </Link>
        <Link to="/" className="admin-quick__card">
          <span className="admin-quick__glyph">↗</span>
          <span>
            <strong>去看看前台</strong>
            <small>{formatDate(new Date().toISOString())}</small>
          </span>
        </Link>
      </div>
    </div>
  );
}
