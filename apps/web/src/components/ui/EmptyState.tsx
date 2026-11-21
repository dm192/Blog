import type { ReactNode } from "react";
import { BrandMark } from "./BrandMark";

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="state-card">
      <span className="state-card__glyph" aria-hidden>
        <BrandMark size={40} />
      </span>
      <h3 className="state-card__title">{title}</h3>
      {description ? <p className="state-card__desc">{description}</p> : null}
      {action ? <div className="state-card__action">{action}</div> : null}
    </div>
  );
}

export function ErrorState({
  title = "这一页走丢了",
  message,
  action,
}: {
  title?: string;
  message?: string;
  action?: ReactNode;
}) {
  return (
    <div className="state-card state-card--error" role="alert">
      <span className="state-card__glyph state-card__glyph--error" aria-hidden>
        ✳
      </span>
      <h3 className="state-card__title">{title}</h3>
      {message ? <p className="state-card__desc">{message}</p> : null}
      {action ? <div className="state-card__action">{action}</div> : null}
    </div>
  );
}
