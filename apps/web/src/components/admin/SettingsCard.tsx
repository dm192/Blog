import { Card } from "@deyloom/react";
import type { ReactNode } from "react";

export function SettingsCard({
  title,
  hint,
  children,
  id,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
  id?: string;
}) {
  return (
    <Card elevation={1} className="settings-card" id={id}>
      <div className="settings-card__head">
        <h2 className="settings-card__title">{title}</h2>
        {hint ? <p className="settings-card__hint">{hint}</p> : null}
      </div>
      <div className="settings-card__body">{children}</div>
    </Card>
  );
}
