import { Link } from "react-router-dom";
import { adminCrumbs } from "../../lib/admin-crumbs";

export function AdminBreadcrumbs({ pathname }: { pathname: string }) {
  const crumbs = adminCrumbs(pathname);
  return (
    <nav className="admin-breadcrumbs" aria-label="面包屑">
      {crumbs.map((crumb, index) => {
        const last = index === crumbs.length - 1;
        return (
          <span key={`${crumb.label}-${index}`} className="admin-breadcrumbs__item">
            {index > 0 ? (
              <span className="admin-breadcrumbs__sep" aria-hidden>
                /
              </span>
            ) : null}
            {crumb.to && !last ? (
              <Link to={crumb.to}>{crumb.label}</Link>
            ) : (
              <span aria-current={last ? "page" : undefined}>{crumb.label}</span>
            )}
          </span>
        );
      })}
    </nav>
  );
}
