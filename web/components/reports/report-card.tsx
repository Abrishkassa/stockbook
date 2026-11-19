"use client";

import { useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { StatusPill } from "@/components/status-pill";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import {
  filterReportRows,
  reportExport,
  reportFileName,
  sortReportRows,
  type ReportColumn,
  type ReportRow,
  type SortDirection,
} from "@/lib/reports";
import { strings } from "@/lib/strings";

type ReportCardProps = {
  businessName: string;
  title: string;
  dateLine: string;
  generatedAt: string;
  columns: ReportColumn[];
  rows: ReportRow[];
  countLabel: string;
  emptyMessage: string;
  rangeTo: string;
};

const actionClass =
  "inline-flex min-h-touch items-center gap-1.5 rounded-action border border-primary bg-card px-2 text-small font-bold text-primary print:hidden xl:min-h-report-action";

const columnWidths: Record<string, string> = {
  number: "3rem",
  code: "5.5rem",
  unit: "4.5rem",
  balance: "5.5rem",
  status: "8rem",
  date: "8rem",
  type: "7rem",
  change: "5.5rem",
  running: "5.5rem",
  quantity: "6.5rem",
  cost: "5.5rem",
  "value-at-cost": "7rem",
  period: "8rem",
  product: "10rem",
  sales: "6rem",
  grossProfit: "6.5rem",
  margin: "4.5rem",
};

function ReportPrintTable({
  columns,
  rows,
}: {
  columns: ReportColumn[];
  rows: ReportRow[];
}) {
  return (
    <table className="w-full table-fixed border-collapse text-small">
      <colgroup>
        {columns.map((column) => (
          <col key={column.key} style={{ width: columnWidths[column.key] }} />
        ))}
      </colgroup>
      <thead>
        <tr className="border-b-2 border-primary bg-page text-left text-small font-bold text-ink">
          {columns.map((column) => (
            <th
              key={column.key}
              scope="col"
              className={`px-2 py-1.5 ${
                column.numeric ? "text-right" : "text-left"
              }`}
            >
              {column.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, rowIndex) => (
          <tr
            key={`${rowIndex}-${row.cells[0] ?? ""}`}
            className={`border-t border-row ${
              row.emphasis ? "bg-page font-bold" : ""
            }`}
          >
            {row.cells.map((cell, index) => {
              const column = columns[index];
              return (
                <td
                  key={`${column?.key ?? index}`}
                  className={`break-words px-2 py-1 align-top ${
                    column?.numeric
                      ? "text-right tabular-nums"
                      : "text-left"
                  } ${
                    column?.bold || row.emphasis
                      ? "font-bold text-ink"
                      : "text-ink"
                  }`}
                >
                  {cell}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function ReportCard({
  businessName,
  title,
  dateLine,
  generatedAt,
  columns,
  rows,
  countLabel,
  emptyMessage,
  rangeTo,
}: ReportCardProps) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{
    column: number;
    direction: SortDirection;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const visible = useMemo(() => {
    const filtered = filterReportRows(rows, query);
    return sort
      ? sortReportRows(
          filtered,
          sort.column,
          sort.direction,
          columns[sort.column]?.numeric ?? false,
        )
      : filtered;
  }, [rows, query, sort, columns]);

  const headers = columns.map((column) => column.label);

  function toggleSort(index: number) {
    setSort((current) =>
      current?.column === index
        ? {
            column: index,
            direction: current.direction === "asc" ? "desc" : "asc",
          }
        : { column: index, direction: "asc" },
    );
  }

  async function copyRows() {
    const exported = reportExport(headers, rows);
    try {
      await navigator.clipboard.writeText(exported.copyText);
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  function downloadCsv() {
    const exported = reportExport(headers, rows);
    const blob = new Blob([exported.csv], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = reportFileName(title, rangeTo);
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  const tableColumns: DataTableColumn<ReportRow>[] = columns.map(
    (column, index) => {
      const active = sort?.column === index;
      return {
        key: column.key,
        header: (
          <button
            type="button"
            onClick={() => toggleSort(index)}
            aria-label={strings.reports.sortBy(column.label)}
            className="inline-flex max-w-full items-center gap-1 font-bold text-white"
          >
            <span className="truncate">{column.label}</span>
            <span aria-hidden="true" className="shrink-0 text-primary-tint">
              {active ? (sort?.direction === "asc" ? "▲" : "▼") : "↕"}
            </span>
          </button>
        ),
        cell: (row) => {
          const cell = row.cells[index] ?? "";
          if (column.pill) {
            return (
              <StatusPill tone={row.tones?.[index] ?? "neutral"}>
                {cell}
              </StatusPill>
            );
          }
          return (
            <span
              className={`block truncate ${
                column.bold || row.emphasis
                  ? "font-bold text-ink"
                  : "text-ink"
              }`}
            >
              {cell}
            </span>
          );
        },
        numeric: column.numeric,
        width: columnWidths[column.key],
        title: (row) => row.cells[index] ?? "",
        ariaSort: active
          ? sort?.direction === "asc"
            ? "ascending"
            : "descending"
          : "none",
        headerClassName: "overflow-hidden",
        className: column.numeric ? "text-right" : "",
      };
    },
  );

  return (
    <section
      aria-label={title}
      className="report-print rounded-card border border-line bg-card p-3 print:px-0 print:py-0"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-card-title font-bold text-ink">
            {businessName}
          </p>
          <p className="text-small text-muted">{strings.appName}</p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-small text-muted">{dateLine}</p>
          <p className="text-small text-muted">{generatedAt}</p>
        </div>
      </div>

      <div className="mt-1.5 border-b-2 border-primary" />

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 xl:flex-nowrap">
        <div className="flex min-w-0 items-baseline gap-2">
          <h2 className="truncate text-card-title font-bold uppercase tracking-[0.4px] text-ink">
            {title}
          </h2>
          <p className="shrink-0 text-small font-semibold text-muted">
            {countLabel}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 xl:flex-nowrap">
          <button type="button" onClick={copyRows} className={actionClass}>
            <Icon name="copy" size={14} />
            {copied ? strings.reports.copied : strings.reports.copy}
          </button>
          <button type="button" onClick={downloadCsv} className={actionClass}>
            <Icon name="download" size={14} />
            {strings.reports.csv}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className={actionClass}
          >
            <Icon name="print" size={14} />
            {strings.reports.print}
          </button>
          <label className="sr-only" htmlFor="report-search">
            {strings.reports.searchLabel}
          </label>
          <input
            id="report-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={strings.reports.searchPlaceholder}
            className="min-h-touch w-44 max-w-full rounded-rail border border-line bg-card px-2 text-body text-ink print:hidden xl:min-h-control xl:text-small"
          />
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="mt-2 rounded-control border border-line bg-page px-3 py-3 text-small text-muted print:hidden">
          {emptyMessage}
        </p>
      ) : (
        <>
          <div className="mt-2 overflow-hidden rounded-control border border-row print:hidden">
            <DataTable
              label={title}
              columns={tableColumns}
              rows={visible}
              rowKey={(row, index) =>
                `${index}-${row.cells[0] ?? ""}-${row.cells[1] ?? ""}`
              }
              resetKey={`${query}|${sort?.column ?? ""}|${sort?.direction ?? ""}`}
              rowClassName={(row) => (row.emphasis ? "bg-page font-bold" : "")}
              desktopFixed
              bare
              empty={strings.pagination.empty}
            />
          </div>

          <div className="mt-2 hidden print:block">
            <ReportPrintTable columns={columns} rows={rows} />
          </div>
        </>
      )}
    </section>
  );
}
