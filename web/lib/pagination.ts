import { strings } from "./strings";

/** Table rows are 38px high on the dense desktop layout. */
export const TABLE_ROW_HEIGHT = 38;
export const DEFAULT_PAGE_SIZE = 8;
export const MIN_PAGE_SIZE = 5;
export const MAX_PAGE_SIZE = 15;
export const MOBILE_PAGE_SIZE = 6;

export type PaginationItem = number | "ellipsis";

export type PageResult<T> = {
  rows: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};

export function pageCount(total: number, pageSize: number): number {
  if (total <= 0) return 1;
  return Math.max(1, Math.ceil(total / Math.max(1, pageSize)));
}

export function clampPage(page: number, totalPages: number): number {
  const last = Math.max(1, totalPages);
  if (!Number.isFinite(page)) return 1;
  return Math.min(Math.max(1, Math.trunc(page)), last);
}

/** "Showing 1-10 of 31". An empty result reads "Showing 0-0 of 0". */
export function pageRangeText(
  page: number,
  pageSize: number,
  total: number,
): string {
  if (total <= 0) return strings.pagination.showingRange(0, 0, 0);

  const current = clampPage(page, pageCount(total, pageSize));
  const first = (current - 1) * pageSize + 1;
  const last = Math.min(current * pageSize, total);

  return strings.pagination.showingRange(first, last, total);
}

/**
 * Page buttons for more than seven pages:
 * 1 … 4 5 6 … 12. Seven or fewer pages are listed in full.
 */
export function pageItems(
  page: number,
  totalPages: number,
): PaginationItem[] {
  const last = Math.max(1, totalPages);
  const current = clampPage(page, last);

  if (last <= 7) {
    return Array.from({ length: last }, (_, index) => index + 1);
  }

  if (current <= 4) {
    return [1, 2, 3, 4, 5, "ellipsis", last];
  }

  if (current >= last - 3) {
    return [
      1,
      "ellipsis",
      last - 4,
      last - 3,
      last - 2,
      last - 1,
      last,
    ];
  }

  return [1, "ellipsis", current - 1, current, current + 1, "ellipsis", last];
}

export function pageSizeForHeight(
  bodyHeight: number,
  rowHeight: number = TABLE_ROW_HEIGHT,
): number {
  if (!Number.isFinite(bodyHeight) || bodyHeight <= 0) {
    return DEFAULT_PAGE_SIZE;
  }

  const rows = Math.floor(bodyHeight / Math.max(1, rowHeight));
  return Math.min(MAX_PAGE_SIZE, Math.max(MIN_PAGE_SIZE, rows));
}

export function pageAfterSearch(
  currentPage: number,
  previousQuery: string,
  nextQuery: string,
): number {
  return previousQuery === nextQuery ? currentPage : 1;
}

/** Slice a list once; the table and its pager share this single result. */
export function paginate<T>(
  rows: readonly T[],
  page: number,
  pageSize: number,
): PageResult<T> {
  const total = rows.length;
  const totalPages = pageCount(total, pageSize);
  const current = clampPage(page, totalPages);
  const start = (current - 1) * pageSize;

  return {
    rows: rows.slice(start, start + pageSize),
    page: current,
    pageSize,
    total,
    totalPages,
  };
}
