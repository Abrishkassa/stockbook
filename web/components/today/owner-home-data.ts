import { formatAddisShortDate } from "@/lib/dates";
import {
  buildHomeData,
  HOME_RANGES,
  type HomeChange,
  type HomeCollection,
  type HomeData,
  type HomeDay,
  type HomeInsight,
  type HomePeriods,
  type HomeRangeKey,
  type HomeTopProduct,
  type SettledHomeReports,
} from "@/lib/home";
import type {
  CustomerSummary,
  DailySummary,
} from "@/lib/api/types";
import { formatEtb } from "@/lib/money";
import { paymentMethodLabel } from "@/lib/payment-methods";
import { strings } from "@/lib/strings";

export const DEFAULT_HOME_RANGE: HomeRangeKey = "30d";

/** `?range=` is user input: unknown, repeated or missing values fall back to 30 days. */
export function parseHomeRange(
  value: string | string[] | undefined,
): HomeRangeKey {
  if (typeof value !== "string") return DEFAULT_HOME_RANGE;

  return HOME_RANGES.some((range) => range === value)
    ? (value as HomeRangeKey)
    : DEFAULT_HOME_RANGE;
}

export function homeRangeHref(range: HomeRangeKey): string {
  return `/?range=${range}`;
}

const RANGE_LABELS: Record<HomeRangeKey, string> = {
  "7d": strings.home.range7d,
  "30d": strings.home.range30d,
  month: strings.home.rangeMonth,
};

export type OwnerRangeOption = {
  key: HomeRangeKey;
  label: string;
  href: string;
};

export function ownerRangeOptions(): OwnerRangeOption[] {
  return HOME_RANGES.map((range) => ({
    key: range,
    label: RANGE_LABELS[range],
    href: homeRangeHref(range),
  }));
}

export type OwnerTrend = "up" | "down" | "flat" | "none";

export function homeChangeTone(change: HomeChange): OwnerTrend {
  if (change.kind === "new") return "up";
  if (change.kind === "missing") return "none";
  if (change.percent > 0) return "up";
  if (change.percent < 0) return "down";
  return "flat";
}

/** Whole percents only; a broken API value still reads as a flat change. */
function safePercent(value: number): number {
  return Number.isFinite(value) ? Math.round(Math.abs(value)) : 0;
}

export function homeChangeText(change: HomeChange, days: number): string {
  if (change.kind === "new") return strings.home.changeNew(days);
  if (change.kind === "missing") return strings.home.changeMissing(days);

  const percent = safePercent(change.percent);
  if (percent === 0) return strings.home.changeFlat(days);
  if (change.percent > 0) return strings.home.changeUp(percent, days);
  return strings.home.changeDown(percent, days);
}

export type OwnerKpiKey = "grossProfit" | "sales" | "collected";

export type OwnerKpiTile = {
  key: OwnerKpiKey;
  label: string;
  value: number | null;
  changeText: string;
  trend: OwnerTrend;
  failed: boolean;
};

const KPI_DEFINITIONS: ReadonlyArray<{
  key: OwnerKpiKey;
  label: string;
}> = [
  { key: "grossProfit", label: strings.home.grossProfit },
  { key: "sales", label: strings.home.sales },
  { key: "collected", label: strings.home.collected },
];

/**
 * The three report-backed tiles. When the current report fails the tiles say so
 * instead of showing a zero that looks like real data.
 */
export function ownerKpiTiles(
  data: HomeData | null,
  periods: HomePeriods,
  failed = false,
  comparisonFailed = false,
): OwnerKpiTile[] {
  return KPI_DEFINITIONS.map(({ key, label }) => {
    if (failed || data === null) {
      return {
        key,
        label,
        value: null,
        changeText: strings.home.couldNotLoad,
        trend: "none",
        failed: true,
      };
    }

    const kpi = data.kpis[key];

    return {
      key,
      label,
      value: kpi.value,
      changeText: comparisonFailed
        ? strings.home.couldNotLoad
        : homeChangeText(kpi.change, periods.days),
      trend: comparisonFailed ? "none" : homeChangeTone(kpi.change),
      failed: false,
    };
  });
}

export type OwnerHomeModel = {
  data: HomeData | null;
  currentFailed: boolean;
  previousFailed: boolean;
  tiles: OwnerKpiTile[];
};

/**
 * The page's report-to-widget mapping. A current failure leaves no chart data; a
 * previous failure keeps every current number and only loses the comparisons.
 */
export function ownerHomeModel(
  reports: Pick<SettledHomeReports, "current" | "previous">,
  periods: HomePeriods,
): OwnerHomeModel {
  const previousFailed = reports.previous.status === "error";
  let currentFailed = reports.current.status === "error";
  let data: HomeData | null = null;

  if (reports.current.status === "ok") {
    try {
      data = buildHomeData(
        reports.current.report,
        reports.previous.status === "ok" ? reports.previous.report : null,
        periods,
      );
    } catch {
      currentFailed = true;
    }
  }

  return {
    data,
    currentFailed,
    previousFailed,
    tiles: ownerKpiTiles(data, periods, currentFailed, previousFailed),
  };
}

export type OwnerDebt = {
  failed: boolean;
  owed: number | null;
  overdue: number | null;
  customerCount: number | null;
};

function finite(value: number | null | undefined): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

/**
 * "Owed to you" keeps the existing daily summary for the amount and counts overdue
 * customers from the existing customer list. A failed list leaves the count unknown
 * but still shows the amount.
 */
export function ownerDebt(
  summary: DailySummary | null,
  customers: readonly CustomerSummary[] | null,
  summaryFailed = false,
): OwnerDebt {
  const customerCount =
    customers === null
      ? null
      : customers.filter((customer) => finite(customer.overdue) > 0).length;

  if (summaryFailed || summary === null) {
    return {
      failed: true,
      owed: null,
      overdue: null,
      customerCount,
    };
  }

  return {
    failed: false,
    owed: finite(summary.totalOwed),
    overdue: finite(summary.overdue),
    customerCount,
  };
}

export function ownerOverdueText(debt: OwnerDebt): string {
  if (debt.overdue === null) return strings.home.couldNotLoad;

  return strings.home.overdueLine(
    formatEtb(debt.overdue),
    debt.customerCount,
  );
}

export function ownerInsightText(insight: HomeInsight | null): string | null {
  if (insight === null) return null;

  if (insight.kind === "costCoverage") {
    const missing = Number.isFinite(insight.missingPercent)
      ? Math.max(0, Math.round(insight.missingPercent))
      : 0;

    return strings.home.insightCoverage(missing);
  }

  if (insight.kind === "productMarginDrop") {
    const points = Number.isFinite(insight.points)
      ? Math.round(insight.points * 10) / 10
      : 0;

    return strings.home.insightMarginDrop(insight.productName, points);
  }

  const percent = safePercent(insight.percent);

  return insight.direction === "up"
    ? strings.home.insightGrossProfitUp(percent)
    : strings.home.insightGrossProfitDown(percent);
}

export function ownerMarginPercent(
  fraction: number | null | undefined,
): string | null {
  if (typeof fraction !== "number" || !Number.isFinite(fraction)) {
    return null;
  }

  const rounded = Math.round(fraction * 1000) / 10;

  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export type OwnerProductItem = {
  label: string;
  value: number;
  secondary: string;
  color?: string;
};

/** Top products stay as text plus a bar; an under-5% margin gets a written warning mark. */
export function ownerProductItems(
  products: readonly HomeTopProduct[],
): OwnerProductItem[] {
  return products.map((product) => {
    const margin = ownerMarginPercent(product.marginPercent);
    const low = margin !== null && product.marginPercent !== null
      ? product.marginPercent < 0.05
      : false;

    return {
      label: product.name,
      value: Number.isFinite(product.grossProfit) ? product.grossProfit : 0,
      secondary:
        margin === null
          ? strings.home.marginUnavailable
          : low
            ? strings.home.marginLow(margin)
            : strings.home.marginValue(margin),
      color: low ? "var(--color-warning-text)" : undefined,
    };
  });
}

export type OwnerDonutSegment = {
  label: string;
  value: number;
};

export function ownerDonutSegments(
  collections: readonly HomeCollection[] | null,
): OwnerDonutSegment[] {
  if (collections === null) return [];

  return collections.map((collection) => ({
    label: paymentMethodLabel(collection.method),
    value: Number.isFinite(collection.amount) ? collection.amount : 0,
  }));
}

export type OwnerChartPoint = {
  label: string;
  bar: number;
  line: number;
};

export function ownerChartPoints(daily: readonly HomeDay[]): OwnerChartPoint[] {
  return daily.map((day) => ({
    label: formatAddisShortDate(day.date),
    bar: finite(day.sales),
    line: finite(day.grossProfit),
  }));
}
