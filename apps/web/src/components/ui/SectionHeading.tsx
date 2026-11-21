import type { ReactNode } from "react";

export function SectionHeading({
  kicker,
  title,
  description,
  action,
}: {
  kicker: string;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <header className="section-heading">
      <div className="section-heading__text">
        <span className="kicker">{kicker}</span>
        <h2 className="section-heading__title">{title}</h2>
        {description ? <p className="section-heading__desc">{description}</p> : null}
      </div>
      {action ? <div className="section-heading__action">{action}</div> : null}
    </header>
  );
}
