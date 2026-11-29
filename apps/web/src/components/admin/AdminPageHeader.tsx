import { useEffect, useRef, type ReactNode } from "react";

export function AdminPageHeader({
  kicker,
  title,
  description,
  actions,
}: {
  kicker: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    // Move focus to the page heading after route changes for keyboard and
    // screen-reader users, without scrolling the page on first paint.
    titleRef.current?.focus({ preventScroll: true });
  }, []);

  return (
    <header className="admin-page__head">
      <div>
        <span className="kicker">{kicker}</span>
        <h1 ref={titleRef} className="admin-page__title" tabIndex={-1}>
          {title}
        </h1>
        {description ? <p className="admin-page__desc">{description}</p> : null}
      </div>
      {actions ? <div className="admin-page__head-actions">{actions}</div> : null}
    </header>
  );
}
