import { useSearchParams } from "react-router-dom";
import { IconButton } from "@deyloom/react";
import { DeyloomIcons } from "@deyloom/react";
import { cn } from "../../lib/format";

interface PaginationProps {
  page: number;
  totalPages: number;
  className?: string;
}

function pageWindow(page: number, totalPages: number): (number | "gap")[] {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }
  const pages: (number | "gap")[] = [1];
  const start = Math.max(2, page - 1);
  const end = Math.min(totalPages - 1, page + 1);
  if (start > 2) pages.push("gap");
  for (let current = start; current <= end; current += 1) pages.push(current);
  if (end < totalPages - 1) pages.push("gap");
  pages.push(totalPages);
  return pages;
}

export function Pagination({ page, totalPages, className }: PaginationProps) {
  const [params, setParams] = useSearchParams();
  if (totalPages <= 1) return null;

  const go = (target: number) => {
    if (target < 1 || target > totalPages || target === page) return;
    const next = new URLSearchParams(params);
    if (target === 1) next.delete("page");
    else next.set("page", String(target));
    setParams(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <nav className={cn("pagination", className)} aria-label="分页">
      <IconButton
        label="上一页"
        variant="outline"
        size="sm"
        disabled={page <= 1}
        onClick={() => go(page - 1)}
      >
        <span className="pagination__chev pagination__chev--prev">
          <DeyloomIcons.ChevronRightIcon />
        </span>
      </IconButton>
      <div className="pagination__pages">
        {pageWindow(page, totalPages).map((item, index) =>
          item === "gap" ? (
            <span className="pagination__gap" key={`gap-${index}`} aria-hidden>
              …
            </span>
          ) : (
            <button
              key={item}
              type="button"
              className={cn("pagination__page", item === page && "is-active")}
              aria-current={item === page ? "page" : undefined}
              onClick={() => go(item)}
            >
              {item}
            </button>
          ),
        )}
      </div>
      <IconButton
        label="下一页"
        variant="outline"
        size="sm"
        disabled={page >= totalPages}
        onClick={() => go(page + 1)}
      >
        <DeyloomIcons.ChevronRightIcon />
      </IconButton>
    </nav>
  );
}
