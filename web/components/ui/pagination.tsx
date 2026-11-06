"use client";

import {
  clampPage,
  pageCount,
  pageItems,
  pageRangeText,
} from "@/lib/pagination";
import { strings } from "@/lib/strings";

type PaginationProps = {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  className?: string;
};

const buttonClass =
  "inline-flex min-h-touch min-w-touch items-center justify-center rounded-action border px-2 text-small font-bold xl:min-h-page-button xl:min-w-page-button";

/**
 * Desktop: showing range, previous/next and numbered pages. Phone: Page N of M
 * with Prev and Next only. The current page is green with aria-current="page".
 */
export function Pagination({
  page,
  pageSize,
  total,
  onPageChange,
  className = "",
}: PaginationProps) {
  const totalPages = pageCount(total, pageSize);
  const current = clampPage(page, totalPages);
  const items = pageItems(current, totalPages);

  if (total <= 0) return null;

  return (
    <nav
      aria-label={strings.pagination.label}
      className={`flex flex-wrap items-center justify-between gap-2 border-t border-row px-2 py-1.5 ${className}`}
    >
      <p className="hidden text-small text-muted xl:block">
        {pageRangeText(current, pageSize, total)}
      </p>
      <p className="text-small font-semibold text-muted xl:hidden">
        {strings.pagination.pageOf(current, totalPages)}
      </p>

      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onPageChange(current - 1)}
          disabled={current <= 1}
          aria-label={strings.pagination.previousPage}
          className={`${buttonClass} border-line bg-card text-ink disabled:cursor-not-allowed disabled:opacity-40`}
        >
          {strings.pagination.prev}
        </button>

        <div className="hidden items-center gap-1 xl:flex">
          {items.map((item, index) =>
            item === "ellipsis" ? (
              <span
                key={`ellipsis-${index}`}
                aria-hidden="true"
                className="px-1 text-small text-muted"
              >
                …
              </span>
            ) : (
              <button
                key={item}
                type="button"
                onClick={() => onPageChange(item)}
                aria-label={strings.pagination.pageNumber(item)}
                aria-current={item === current ? "page" : undefined}
                className={`${buttonClass} ${
                  item === current
                    ? "border-primary bg-primary text-white"
                    : "border-line bg-card text-ink hover:bg-page"
                }`}
              >
                {item}
              </button>
            ),
          )}
        </div>

        <button
          type="button"
          onClick={() => onPageChange(current + 1)}
          disabled={current >= totalPages}
          aria-label={strings.pagination.nextPage}
          className={`${buttonClass} border-line bg-card text-ink disabled:cursor-not-allowed disabled:opacity-40`}
        >
          {strings.pagination.next}
        </button>
      </div>
    </nav>
  );
}
