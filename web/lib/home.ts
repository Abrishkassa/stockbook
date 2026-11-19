import type { ProfitReport } from "@/lib/api/types";
import { addisDateRange, addisToday } from "@/lib/dates";

export const HOME_RANGES = ["7d", "30d", "month"] as const;

export type HomeRangeKey = (typeof HOME_RANGES)[number];

export type HomeRange = {
  from: string;
  to: string;
};

export type HomePeriods = {
  key: HomeRangeKey;
  days: number;
  current: HomeRange;
  previous: HomeRange;
};

const FIXED_RANGE_DAYS: Record<Exclude<HomeRangeKey, "month">, number> = {
  "7d": 7,
  "30d": 30,
};

/** The Addis day before `date`, read through the existing UTC-safe date helper. */
function dayBefore(date: string): string {
  return addisDateRange(date, 2)[0];
}

/**
 * Selects the current and previous Addis calendar windows. The previous window has
 * the same number of days and ends the day before the current one starts. For "month"
 * that means the same number of days before the first of the month.
 */
export function homePeriods(
  key: HomeRangeKey,
  today: string = addisToday(),
): HomePeriods {
  let days: number;
  let from: string;

  if (key === "month") {
    const dayOfMonth = Number(today.slice(8, 10));
    days = Number.isInteger(dayOfMonth) && dayOfMonth > 0 ? dayOfMonth : 1;
    from = `${today.slice(0, 7)}-01`;
  } else {
    days = FIXED_RANGE_DAYS[key];
    from = addisDateRange(today, days)[0];
  }

  const previousTo = dayBefore(from);

  return {
    key,
    days,
    current: { from, to: today },
    previous: { from: addisDateRange(previousTo, days)[0], to: previousTo },
  };
}

/** Profit reports always use Addis day rows for the Home charts. */
export function homeProfitQuery(range: HomeRange): string {
  return new URLSearchParams({
    from: range.from,
    to: range.to,
    groupBy: "day",
  }).toString();
}

/**
 * A change against the previous window. "new" means the previous value was zero;
 * "missing" means the previous value or report is unavailable. Neither case ever
 * produces NaN or Infinity.
 */
export type HomeChange =
  | { kind: "change"; percent: number }
  | { kind: "new" }
  | { kind: "missing" };

export function homePercentChange(
  current: number,
  previous: number | null | undefined,
): HomeChange {
  const now = Number.isFinite(current) ? current : 0;
  const before =
    typeof previous === "number" && Number.isFinite(previous) ? previous : null;

  if (before === null) {
    return { kind: "missing" };
  }
  if (before === 0) {
    if (now > 0) return { kind: "new" };
    if (now === 0) return { kind: "change", percent: 0 };
    return { kind: "missing" };
  }
  if (before < 0) {
    return { kind: "missing" };
  }

  return { kind: "change", percent: ((now - before) / before) * 100 };
}

export type HomeKpi = {
  value: number;
  change: HomeChange;
};

export type HomeKpis = {
  grossProfit: HomeKpi;
  sales: HomeKpi;
  collected: HomeKpi;
};

export type HomeDay = {
  date: string;
  sales: number;
  grossProfit: number;
};

export type HomeTopProduct = {
  itemId: string;
  name: string;
  grossProfit: number;
  /** Fraction from the API: 0.35548 means 35.548%. */
  marginPercent: number | null;
};

export type HomeCoverage = {
  /** Fraction from the API: 0.94 means 94%. */
  percent: number | null;
  /** Percentage points without cost, ready for the insight sentence. */
  missingPercent: number | null;
  linesWithoutCost: number;
};

export type HomeCollection = {
  method: string;
  amount: number;
};

export type HomeInsight =
  | {
      kind: "costCoverage";
      /** Percentage points, e.g. 85 for 0.85. */
      coveragePercent: number;
      /** Percentage points without cost, e.g. 15. */
      missingPercent: number;
    }
  | {
      kind: "productMarginDrop";
      itemId: string;
      productName: string;
      /** Percentage points, e.g. 5 means five margin points. */
      points: number;
    }
  | {
      kind: "grossProfitChange";
      direction: "up" | "down";
      /** Signed percent change against the previous window. */
      percent: number;
    };

export type HomeData = {
  kpis: HomeKpis;
  daily: HomeDay[];
  topProducts: HomeTopProduct[];
  coverage: HomeCoverage;
  collections: HomeCollection[] | null;
  insight: HomeInsight | null;
};

export type HomeReportResult =
  | { status: "ok"; report: ProfitReport }
  | { status: "error" };

export type SettledHomeReports = {
  current: HomeReportResult;
  previous: HomeReportResult;
};

function finite(value: number | null | undefined): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function finiteOrNull(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function topProducts(report: ProfitReport): HomeTopProduct[] {
  return [...report.products]
    .filter((product) => Number.isFinite(product.grossProfit))
    .sort(
      (a, b) =>
        b.grossProfit - a.grossProfit || a.name.localeCompare(b.name),
    )
    .slice(0, 5)
    .map((product) => ({
      itemId: product.itemId,
      name: product.name,
      grossProfit: product.grossProfit,
      marginPercent: finiteOrNull(product.marginPercent),
    }));
}

function coverageOf(report: ProfitReport): HomeCoverage {
  const percent = finiteOrNull(report.summary.costCoveragePercent);

  return {
    percent,
    missingPercent:
      percent === null
        ? null
        : Math.min(100, Math.max(0, 100 - Math.round(percent * 100))),
    linesWithoutCost: finite(report.summary.linesWithoutCost),
  };
}

const COLLECTION_ORDER = ["Cash", "BankTransfer", "MobileMoney", "Cheque"];

/**
 * The profit report already carries collectionsByMethod, so the donut needs no
 * backend change. Zero-value methods are left out; null hides the donut entirely.
 */
function collectionsOf(report: ProfitReport): HomeCollection[] | null {
  const rows = report.summary.collectionsByMethod
    .filter(
      (collection) =>
        typeof collection.method === "string" &&
        collection.method.length > 0 &&
        Number.isFinite(collection.amount) &&
        collection.amount > 0,
    )
    .map((collection) => ({
      method: collection.method,
      amount: collection.amount,
    }))
    .sort((a, b) => {
      const left = COLLECTION_ORDER.indexOf(a.method);
      const right = COLLECTION_ORDER.indexOf(b.method);
      const leftRank = left === -1 ? COLLECTION_ORDER.length : left;
      const rightRank = right === -1 ? COLLECTION_ORDER.length : right;

      return leftRank - rightRank || a.method.localeCompare(b.method);
    });

  return rows.length > 0 ? rows : null;
}

function dailySeries(
  report: ProfitReport,
  periods: HomePeriods,
): HomeDay[] {
  const rowsByDate = new Map(
    report.rows.map((row) => [row.periodStart, row]),
  );

  return addisDateRange(periods.current.to, periods.days).map((date) => {
    const row = rowsByDate.get(date);

    return {
      date,
      sales: finite(row?.revenue),
      grossProfit: finite(row?.grossProfit),
    };
  });
}

/**
 * Rule-based insight, at most one. Priority is coverage, then a top-product margin
 * drop, then a gross-profit swing. Text lives in lib/strings so the page can localize.
 */
export function homeInsight(
  current: ProfitReport,
  previous: ProfitReport | null,
): HomeInsight | null {
  const coverage = coverageOf(current);

  if (coverage.percent !== null && coverage.percent < 0.9) {
    return {
      kind: "costCoverage",
      coveragePercent: Math.min(
        100,
        Math.max(0, Math.round(coverage.percent * 100)),
      ),
      missingPercent: coverage.missingPercent ?? 0,
    };
  }

  if (previous !== null) {
    const previousMargins = new Map(
      previous.products.map((product) => [
        product.itemId,
        finiteOrNull(product.marginPercent),
      ]),
    );
    let worst: { product: HomeTopProduct; points: number } | null = null;

    for (const product of topProducts(current)) {
      const before = previousMargins.get(product.itemId) ?? null;

      if (product.marginPercent === null || before === null) continue;

      const points = (before - product.marginPercent) * 100;

      if (
        points >= 5 - 1e-9 &&
        (worst === null || points > worst.points)
      ) {
        worst = { product, points };
      }
    }

    if (worst !== null) {
      return {
        kind: "productMarginDrop",
        itemId: worst.product.itemId,
        productName: worst.product.name,
        points: Math.round(worst.points * 10) / 10,
      };
    }

    const change = homePercentChange(
      current.summary.grossProfit,
      previous.summary.grossProfit,
    );

    if (
      change.kind === "change" &&
      Math.abs(change.percent) >= 10 - 1e-9
    ) {
      return {
        kind: "grossProfitChange",
        direction: change.percent >= 0 ? "up" : "down",
        percent: change.percent,
      };
    }
  }

  return null;
}

export function buildHomeData(
  current: ProfitReport,
  previous: ProfitReport | null,
  periods: HomePeriods,
): HomeData {
  return {
    kpis: {
      grossProfit: {
        value: finite(current.summary.grossProfit),
        change: homePercentChange(
          current.summary.grossProfit,
          previous?.summary.grossProfit,
        ),
      },
      sales: {
        value: finite(current.summary.revenue),
        change: homePercentChange(
          current.summary.revenue,
          previous?.summary.revenue,
        ),
      },
      collected: {
        value: finite(current.summary.collectionsTotal),
        change: homePercentChange(
          current.summary.collectionsTotal,
          previous?.summary.collectionsTotal,
        ),
      },
    },
    daily: dailySeries(current, periods),
    topProducts: topProducts(current),
    coverage: coverageOf(current),
    collections: collectionsOf(current),
    insight: homeInsight(current, previous),
  };
}

/**
 * Promise.allSettled already keeps one failure from rejecting the other request;
 * this turns the pair into plain markers a server page can render without throwing.
 */
export function settleHomeReports(
  current: PromiseSettledResult<ProfitReport>,
  previous: PromiseSettledResult<ProfitReport>,
): SettledHomeReports {
  return {
    current:
      current.status === "fulfilled"
        ? { status: "ok", report: current.value }
        : { status: "error" },
    previous:
      previous.status === "fulfilled"
        ? { status: "ok", report: previous.value }
        : { status: "error" },
  };
}
