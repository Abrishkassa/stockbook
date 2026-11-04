"use client";

import { useState, type ReactNode } from "react";
import { paginate } from "@/lib/pagination";
import { strings } from "@/lib/strings";
import { Pagination } from "./pagination";
import { usePageSize } from "./use-page-size";

export type DataTableColumn<T> = {
  key: string;
  header: ReactNode;
  cell: (row: T, index: number) => ReactNode;
  numeric?: boolean;
  className?: string;
  headerClassName?: string;
  title?: (row: T) => string;
  width?: string;
  ariaSort?: "ascending" | "descending" | "none";
};

type DataTableProps<T> = {
  columns: readonly DataTableColumn<T>[];
  rows: readonly T[];
  rowKey: (row: T, index: number) => string;
  label: string;
  empty?: ReactNode;
  loading?: boolean;
  error?: ReactNode;
  resetKey?: string | number | null;
  className?: string;
  bare?: boolean;
  footer?: ReactNode;
  mobileRow?: (row: T, index: number) => ReactNode;
  rowClassName?: (row: T, index: number) => string;
  desktopFixed?: boolean;
  desktopMinWidthClass?: string;
  paginated?: boolean;
};

/**
 * Shared dense table: sticky 34px header, 38px rows, numeric alignment, no
 * internal scrollbar and built-in pagination driven by the available height.
 */
export function DataTable<T>({
  columns,
  rows,
  rowKey,
  label,
  empty,
  loading = false,
  error,
  resetKey,
  className = "",
  bare = false,
  footer,
  mobileRow,
  rowClassName,
  desktopFixed = false,
  desktopMinWidthClass = "min-w-[52rem]",
  paginated = true,
}: DataTableProps<T>) {
  const { ref, pageSize } = usePageSize<HTMLDivElement>();
  const [pagination, setPagination] = useState<{
    resetKey: string | number | null | undefined;
    page: number;
  }>({ resetKey, page: 1 });
  const page =
    pagination.resetKey === resetKey ? pagination.page : 1;

  function changePage(next: number) {
    setPagination({ resetKey, page: next });
  }

  if (loading) {
    return (
      <div className={`${bare ? "" : "rounded-card border border-line bg-card"} px-3 py-6 text-small text-muted ${className}`}>
        {strings.pagination.loading}
      </div>
    );
  }

  if (error) {
    return (
      <div className={`${bare ? "" : "rounded-card border border-line bg-card"} px-3 py-6 text-small font-semibold text-danger ${className}`} role="alert">
        {error}
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div className={`${bare ? "" : "rounded-card border border-line bg-card"} px-3 py-6 text-small text-muted ${className}`}>
        {empty ?? strings.pagination.empty}
      </div>
    );
  }

  const result = paginated
    ? paginate(rows, page, pageSize)
    : {
        rows: [...rows],
        page: 1,
        pageSize: Math.max(1, rows.length),
        total: rows.length,
        totalPages: 1,
      };

  return (
    <div
      ref={ref}
      className={`${bare ? "" : "rounded-card border border-line bg-card"} min-w-0 ${className}`}
    >
      <div
        className={
          mobileRow
            ? "hidden overflow-x-auto xl:block"
            : "overflow-x-auto"
        }
      >
        <table
          aria-label={label}
          className={`w-full border-collapse text-table ${
            desktopFixed
              ? `${desktopMinWidthClass} xl:min-w-0 xl:table-fixed`
              : ""
          }`}
        >
          <thead className="sticky top-0 z-10 bg-primary">
            <tr className="h-table-head text-left font-bold text-white">
              {columns.map((column) => (
                <th
                  key={column.key}
                  scope="col"
                  aria-sort={column.ariaSort}
                  style={column.width ? { width: column.width } : undefined}
                  className={`whitespace-nowrap px-2.5 text-small font-bold ${
                    column.numeric ? "text-right" : "text-left"
                  } ${column.headerClassName ?? ""}`}
                >
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {result.rows.map((row, index) => (
              <tr
                key={rowKey(row, index)}
                className={`h-table-row border-t border-row ${
                  rowClassName?.(row, index) ?? ""
                }`}
              >
                {columns.map((column) => (
                  <td
                    key={column.key}
                    title={column.title?.(row)}
                    className={`whitespace-nowrap px-2.5 py-0 align-middle ${
                      column.numeric ? "text-right tabular-nums" : "text-left"
                    } ${column.className ?? ""}`}
                  >
                    {column.cell(row, index)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {mobileRow ? (
        <ul className="divide-y divide-row xl:hidden">
          {result.rows.map((row, index) => (
            <li key={rowKey(row, index)}>{mobileRow(row, index)}</li>
          ))}
        </ul>
      ) : null}

      {footer}

      {paginated ? (
        <Pagination
          page={result.page}
          pageSize={pageSize}
          total={result.total}
          onPageChange={changePage}
        />
      ) : null}
    </div>
  );
}
