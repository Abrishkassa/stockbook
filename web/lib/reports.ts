import type { BinCardEntry, ItemListItem, Role } from "@/lib/api/types";
import { addisDateRange, addisToday, formatAddisDateTime } from "@/lib/dates";
import { isAddisDay, type RawSearchParams } from "@/lib/history";
import { formatQuantity } from "@/lib/quantity";
import { OWNER_WAREHOUSE_ACCOUNTANT, ALL_ROLES } from "@/lib/roles";
import { binCardTypeLabel, formatStockChange } from "@/lib/stock";
import { strings } from "@/lib/strings";

export const REPORT_RANGE_DAYS = 30;

export type ReportRange = { from: string; to: string };

export type ReportColumn = {
  key: string;
  label: string;
  numeric?: boolean;
  bold?: boolean;
  pill?: boolean;
};

export type ReportRow = {
  cells: string[];
  /** Optional pill tone per cell index, used by the status column. */
  tones?: ("success" | "warning" | "danger" | "neutral" | null)[];
  emphasis?: boolean;
};

export type SortDirection = "asc" | "desc";

function first(value: string | string[] | undefined): string {
  return typeof value === "string" ? value : "";
}

/** The default report window is the last 30 Addis calendar days, oldest first. */
export function defaultReportRange(today: string = addisToday()): ReportRange {
  const days = addisDateRange(today, REPORT_RANGE_DAYS);
  return { from: days[0], to: today };
}

export function validateReportRange(from: string, to: string): string | null {
  if (from && !isAddisDay(from)) return strings.reports.rangeInvalid;
  if (to && !isAddisDay(to)) return strings.reports.rangeInvalid;
  if (from && to && from > to) return strings.reports.fromAfterTo;
  return null;
}

/* ---------------------------------------------------------------- filters */

export type BalanceFilters = {
  asOf: string;
  q: string;
  lowOnly: boolean;
  showZero: boolean;
  preview: boolean;
};

export function readBalanceFilters(
  params: RawSearchParams,
  today: string = addisToday(),
): BalanceFilters {
  const asOf = first(params.asOf);

  return {
    asOf: isAddisDay(asOf) ? asOf : today,
    q: first(params.q).trim(),
    lowOnly: first(params.low) === "1",
    showZero: first(params.zero) === "1",
    preview: first(params.preview) === "1",
  };
}

export function buildBalancePath(filters: BalanceFilters): string {
  const query = new URLSearchParams({ asOf: filters.asOf });
  if (filters.preview) query.set("preview", "1");
  if (filters.q) query.set("q", filters.q);
  if (filters.lowOnly) query.set("low", "1");
  if (filters.showZero) query.set("zero", "1");
  return `/stock/balance?${query.toString()}`;
}

export type BinCardFilters = {
  itemId: string;
  from: string;
  to: string;
  preview: boolean;
};

export function readBinCardFilters(
  params: RawSearchParams,
  today: string = addisToday(),
): BinCardFilters {
  const range = defaultReportRange(today);
  const from = first(params.from);
  const to = first(params.to);

  return {
    itemId: first(params.itemId),
    from: from || range.from,
    to: to || range.to,
    preview: first(params.preview) === "1",
  };
}

export function buildBinCardPath(filters: BinCardFilters): string {
  const query = new URLSearchParams();
  if (filters.preview) query.set("preview", "1");
  if (filters.itemId) query.set("itemId", filters.itemId);
  query.set("from", filters.from);
  query.set("to", filters.to);
  return `/stock/bin-card?${query.toString()}`;
}

export function readMovementRange(
  params: RawSearchParams,
  today: string = addisToday(),
): ReportRange {
  const range = defaultReportRange(today);
  const from = first(params.from);
  const to = first(params.to);
  return { from: from || range.from, to: to || range.to };
}

export type ReportTab = { href: string; label: string };

const REPORT_TABS: readonly (ReportTab & { roles: readonly Role[] })[] = [
  {
    href: "/stock/balance",
    label: strings.reports.tabs.balance,
    roles: ALL_ROLES,
  },
  {
    href: "/stock/movements",
    label: strings.reports.tabs.movements,
    roles: OWNER_WAREHOUSE_ACCOUNTANT,
  },
  {
    href: "/stock/bin-card",
    label: strings.reports.tabs.binCard,
    roles: ALL_ROLES,
  },
];

export function reportTabsForRole(role: Role | null): ReportTab[] {
  return REPORT_TABS.filter(
    (tab) => role !== null && tab.roles.includes(role),
  ).map(({ href, label }) => ({ href, label }));
}

/* ----------------------------------------------------------- balance rows */

/**
 * The largest selling unit whose factor divides the balance exactly, for example
 * "1,750 kg = 35 bag". A factor that does not divide cleanly is left out so the
 * report never shows a rounded, misleading conversion.
 */
export function sellingUnitConversion(item: ItemListItem): string {
  if (item.balance <= 0) return strings.reports.noValue;

  const unit = [...item.sellingUnits]
    .filter(
      (candidate) =>
        candidate.factorToBase > 1 &&
        Number.isFinite(candidate.factorToBase) &&
        divides(item.balance, candidate.factorToBase),
    )
    .sort((a, b) => b.factorToBase - a.factorToBase)[0];

  if (!unit) return strings.reports.noValue;

  return `${formatQuantity(item.balance)} ${item.baseUnit} = ${formatQuantity(
    item.balance / unit.factorToBase,
  )} ${unit.unitName}`;
}

function divides(value: number, factor: number): boolean {
  const ratio = value / factor;
  return Math.abs(ratio - Math.round(ratio)) < 1e-9;
}

export type BalanceStatus = {
  tone: "success" | "warning" | "danger";
  label: string;
};

export function balanceStatus(item: ItemListItem): BalanceStatus {
  if (item.balance <= 0) {
    return { tone: "danger", label: strings.reports.statusOut };
  }
  if (item.reorderLevel > 0 && item.balance <= item.reorderLevel) {
    return {
      tone: "warning",
      label: strings.reports.statusLow(
        formatQuantity(item.reorderLevel),
        item.baseUnit,
      ),
    };
  }
  return { tone: "success", label: strings.reports.statusOk };
}

export function filterBalanceItems(
  items: readonly ItemListItem[],
  filters: BalanceFilters,
): ItemListItem[] {
  const needle = filters.q.toLocaleLowerCase();

  return items.filter((item) => {
    if (!filters.showZero && item.balance === 0) return false;
    if (filters.lowOnly) {
      if (!(item.reorderLevel > 0 && item.balance <= item.reorderLevel)) {
        return false;
      }
    }
    if (!needle) return true;
    return [item.name, item.sku ?? "", item.baseUnit]
      .join(" ")
      .toLocaleLowerCase()
      .includes(needle);
  });
}

export function balanceColumns(): ReportColumn[] {
  return [
    { key: "number", label: strings.reports.columns.number, numeric: true },
    { key: "code", label: strings.reports.columns.code },
    { key: "item", label: strings.reports.columns.item, bold: true },
    { key: "unit", label: strings.reports.columns.unit },
    { key: "balance", label: strings.reports.columns.balance, numeric: true, bold: true },
    { key: "selling-unit", label: strings.reports.columns.sellingUnit },
    { key: "status", label: strings.reports.columns.status, pill: true },
  ];
}

export function balanceRows(items: readonly ItemListItem[]): ReportRow[] {
  return items.map((item, index) => {
    const status = balanceStatus(item);
    return {
      cells: [
        String(index + 1),
        item.sku ?? strings.reports.noValue,
        item.name,
        item.baseUnit,
        formatQuantity(item.balance),
        sellingUnitConversion(item),
        status.label,
      ],
      tones: [null, null, null, null, null, null, status.tone],
    };
  });
}

/* ------------------------------------------------------------- bin card */

export type BinCardReport = {
  opening: number;
  closing: number;
  rows: BinCardEntry[];
};

function addisDayOf(value: string): string {
  const date = new Date(value);
  return addisToday(date);
}

/**
 * Opening balance is the running balance of the last row before `from`. Rows are filtered
 * to the range client-side because the backend returns the whole card.
 */
export function binCardReport(
  entries: readonly BinCardEntry[],
  from: string,
  to: string,
): BinCardReport {
  const ordered = [...entries].sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
  );
  const rows = ordered.filter((entry) => {
    const day = addisDayOf(entry.date);
    return (!from || day >= from) && (!to || day <= to);
  });
  const before = ordered.filter(
    (entry) => from !== "" && addisDayOf(entry.date) < from,
  );
  const opening =
    before.length > 0 ? before[before.length - 1].runningBalance : 0;
  const closing = rows.length > 0 ? rows[rows.length - 1].runningBalance : opening;

  return { opening, closing, rows };
}

export function binCardColumns(): ReportColumn[] {
  return [
    { key: "date", label: strings.reports.columns.date },
    { key: "type", label: strings.reports.columns.type },
    { key: "change", label: strings.reports.columns.change, numeric: true },
    { key: "balance", label: strings.reports.columns.running, numeric: true, bold: true },
    { key: "reason", label: strings.reports.columns.reason },
    { key: "supplier", label: strings.reports.columns.supplier },
    { key: "reference", label: strings.reports.columns.reference },
  ];
}

export function binCardRows(report: BinCardReport): ReportRow[] {
  const rows: ReportRow[] = [
    {
      cells: [
        strings.reports.opening,
        "",
        "",
        formatQuantity(report.opening),
        "",
        "",
        "",
      ],
      emphasis: true,
    },
  ];

  for (const entry of report.rows) {
    rows.push({
      cells: [
        formatAddisDateOnly(entry.date),
        binCardTypeLabel(entry.type, entry.change),
        formatStockChange(entry.change),
        formatQuantity(entry.runningBalance),
        entry.reason ?? strings.reports.noValue,
        entry.supplierName ?? strings.reports.noValue,
        entry.documentRef ?? strings.reports.noValue,
      ],
    });
  }

  rows.push({
    cells: [
      strings.reports.closing,
      "",
      "",
      formatQuantity(report.closing),
      "",
      "",
      "",
    ],
    emphasis: true,
  });

  return rows;
}

function formatAddisDateOnly(value: string): string {
  return formatAddisDateTime(value).split(",")[0];
}

/* ------------------------------------------------------------- csv / copy */

export function csvCell(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** Excel needs a UTF-8 BOM to read Ethiopic text correctly. */
export function toCsv(headers: readonly string[], rows: readonly string[][]): string {
  const lines = [headers, ...rows].map((row) => row.map(csvCell).join(","));
  return `\uFEFF${lines.join("\r\n")}`;
}

export function toCopyText(
  headers: readonly string[],
  rows: readonly string[][],
): string {
  return [headers, ...rows].map((row) => row.join("\t")).join("\n");
}

export type ReportExport = {
  cells: string[][];
  copyText: string;
  csv: string;
  rowCount: number;
};

/** Exports always receive every report row, never the current page slice. */
export function reportExport(
  headers: readonly string[],
  rows: readonly ReportRow[],
): ReportExport {
  const cells = rows.map((row) => row.cells);
  return {
    cells,
    copyText: toCopyText(headers, cells),
    csv: toCsv(headers, cells),
    rowCount: cells.length,
  };
}

/* -------------------------------------------------------- search / sort */

export function filterReportRows(
  rows: readonly ReportRow[],
  query: string,
): ReportRow[] {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return [...rows];
  return rows.filter((row) =>
    row.cells.join(" ").toLocaleLowerCase().includes(needle),
  );
}

export function compareReportCells(
  a: string,
  b: string,
  numeric: boolean,
): number {
  if (numeric) {
    const left = Number(a.replace(/[^0-9.-]/g, ""));
    const right = Number(b.replace(/[^0-9.-]/g, ""));
    if (Number.isFinite(left) && Number.isFinite(right)) return left - right;
  }
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

export function sortReportRows(
  rows: readonly ReportRow[],
  column: number,
  direction: SortDirection,
  numeric: boolean,
): ReportRow[] {
  const factor = direction === "asc" ? 1 : -1;
  return [...rows].sort(
    (a, b) =>
      factor * compareReportCells(a.cells[column] ?? "", b.cells[column] ?? "", numeric),
  );
}

export function reportFileName(title: string, to: string): string {
  return `${title.toLocaleLowerCase().replace(/[^a-z0-9]+/g, "-")}-${to}.csv`;
}
