"use client";

import { useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { StatusPill } from "@/components/status-pill";
import {
  filterReportRows,
  reportFileName,
  sortReportRows,
  toCopyText,
  toCsv,
  type ReportColumn,
  type ReportRow,
  type SortDirection,
} from "@/lib/reports";
import { useI18n, useStrings } from "@/lib/i18n/client";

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
  "inline-flex h-report-action items-center gap-1.5 rounded-action border border-primary bg-card px-2.5 text-report-meta font-bold text-primary print:hidden";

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
  const strings = useStrings();
  const { locale } = useI18n();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{
    column: number;
    direction: SortDirection;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const visible = useMemo(() => {
    const filtered = filterReportRows(rows, query, locale);
    return sort
      ? sortReportRows(
          filtered,
          sort.column,
          sort.direction,
          columns[sort.column]?.numeric ?? false,
          locale,
        )
      : filtered;
  }, [rows, query, sort, columns, locale]);

  const headers = columns.map((column) => column.label);
  const cells = visible.map((row) => row.cells);

  function toggleSort(index: number) {
    setSort((current) =>
      current?.column === index
        ? { column: index, direction: current.direction === "asc" ? "desc" : "asc" }
        : { column: index, direction: "asc" },
    );
  }

  async function copyRows() {
    const text = toCopyText(headers, cells);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  function downloadCsv() {
    const csv = toCsv(headers, cells);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = reportFileName(title, rangeTo);
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <section
      aria-label={title}
      className="report-print rounded-card border border-line bg-card px-4 pb-4 pt-3.5 print:px-0 print:pb-0 print:pt-0"
    >
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="min-w-0">
          <p className="break-words text-report-brand font-bold text-ink">
            {businessName}
          </p>
          <p className="text-report-meta text-muted">{strings.appName}</p>
        </div>
        <div className="text-right">
          <p className="text-report-meta text-muted">{dateLine}</p>
          <p className="text-report-meta text-muted">{generatedAt}</p>
        </div>
      </div>

      <div className="mt-2 border-b-[3px] border-primary" />

      <h2 className="mt-2 text-center text-report-title font-bold uppercase tracking-[0.5px] text-ink">
        {title}
      </h2>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-report-meta font-semibold text-muted">{countLabel}</p>
        <div className="flex flex-wrap items-center gap-2">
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
            className="h-report-action w-report-search rounded-action border border-line bg-card px-2 text-small text-ink print:hidden"
          />
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="mt-3 rounded-control border border-line bg-page px-3 py-4 text-small text-muted">
          {emptyMessage}
        </p>
      ) : (
        <div className="mt-3 max-h-[70vh] overflow-auto rounded-control border border-row">
          <table className="w-full min-w-[42rem] border-collapse text-small">
            <thead className="sticky top-0 z-10 bg-primary">
              <tr className="text-left text-report-meta font-bold text-white">
                {columns.map((column, index) => {
                  const active = sort?.column === index;
                  return (
                    <th
                      key={column.key}
                      scope="col"
                      aria-sort={
                        active
                          ? sort?.direction === "asc"
                            ? "ascending"
                            : "descending"
                          : "none"
                      }
                      className={`whitespace-nowrap px-2.5 py-2 font-bold ${
                        column.numeric ? "text-right" : "text-left"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleSort(index)}
                        className="inline-flex items-center gap-1 font-bold text-white"
                      >
                        {column.label}
                        <span aria-hidden="true" className="text-primary-tint">
                          {active ? (sort?.direction === "asc" ? "▲" : "▼") : "↕"}
                        </span>
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {visible.map((row, rowIndex) => (
                <tr
                  key={`${rowIndex}-${row.cells[0]}`}
                  className={`border-t border-row ${
                    row.emphasis ? "bg-page font-bold" : ""
                  }`}
                >
                  {row.cells.map((cell, index) => {
                    const column = columns[index];
                    return (
                      <td
                        key={`${column?.key ?? index}`}
                        className={`px-2.5 py-1.5 align-top ${
                          column?.numeric
                            ? "text-right tabular-nums"
                            : "text-left"
                        } ${column?.bold || row.emphasis ? "font-bold text-ink" : "text-ink"}`}
                      >
                        {column?.pill ? (
                          <StatusPill tone={row.tones?.[index] ?? "neutral"}>
                            {cell}
                          </StatusPill>
                        ) : (
                          cell
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
