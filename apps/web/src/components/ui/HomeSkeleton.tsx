import { Skeleton } from "@deyloom/react";

/** Layout-shaped loading state shown before the homepage data arrives. */
export function HomeSkeleton() {
  return (
    <div className="home-skeleton" aria-busy="true" aria-label="正在加载首页">
      <div className="home-skeleton__hero">
        <div className="home-skeleton__copy">
          <Skeleton variant="text" width={150} height={14} />
          <Skeleton variant="text" width="82%" height={64} />
          <Skeleton variant="text" width="58%" height={64} />
          <Skeleton variant="text" width="72%" height={18} />
          <div className="home-skeleton__actions">
            <Skeleton variant="rect" width={130} height={44} />
            <Skeleton variant="rect" width={110} height={44} />
          </div>
          <div className="home-skeleton__facts">
            <Skeleton variant="text" width={74} height={30} />
            <Skeleton variant="text" width={74} height={30} />
            <Skeleton variant="text" width={74} height={30} />
          </div>
        </div>
        <div className="home-skeleton__orb">
          <span />
          <span />
          <span />
        </div>
      </div>
      <div className="home-skeleton__marquee">
        <Skeleton variant="rect" height={46} />
      </div>
      <div className="home-skeleton__section">
        <div className="home-skeleton__title">
          <Skeleton variant="text" width={110} height={12} />
          <Skeleton variant="text" width={260} height={30} />
        </div>
        <Skeleton variant="rect" height={310} />
      </div>
      <div className="home-skeleton__grid">
        {[0, 1, 2, 3, 4, 5].map((item) => (
          <div className="home-skeleton__card" key={item}>
            <Skeleton variant="rect" height={170} />
            <Skeleton variant="text" width="34%" height={12} />
            <Skeleton variant="text" lines={2} height={18} />
          </div>
        ))}
      </div>
    </div>
  );
}
