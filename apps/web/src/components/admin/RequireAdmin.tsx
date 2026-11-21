import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { PageLoader } from "../ui/PageLoader";
import { useAuthStatus, useMe } from "../../lib/hooks";

export function RequireAdmin({ children }: { children: ReactNode }) {
  const { data: status, isLoading: statusLoading } = useAuthStatus();
  const { data: user, isLoading: meLoading } = useMe();
  const location = useLocation();
  const returnTo = `${location.pathname}${location.search}`;

  if (statusLoading || meLoading) return <PageLoader label="正在确认你的身份…" />;
  if (status?.needsSetup) {
    return <Navigate to="/setup" replace />;
  }
  if (!user) {
    return <Navigate to={`/login?returnTo=${encodeURIComponent(returnTo)}`} replace />;
  }
  if (user.role !== "admin") {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
}
