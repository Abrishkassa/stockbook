import { describe, expect, it } from "vitest";
import type {
  ProfitProductRow,
  ProfitReport,
  ProfitSummary,
} from "../lib/api/types";
import { addisToday } from "../lib/dates";
import { parseHomeRange } from "../components/today/owner-home-data";
import {
  buildHomeData,
  homeInsight,
  homePercentChange,
  homePeriods,
  homeProfitQuery,
  settleHomeReports,
} from "../lib/home";

function summary(overrides: Partial<ProfitSummary> = {}): ProfitSummary {
  return {
    revenue: 0,
    revenueWithCost: 0,
    costOfGoods: 0,
    grossProfit: 0,
    marginPercent: null,
    costCoveragePercent: null,
    linesWithoutCost: 0,
    voidedRevenue: 0,
    voidedCost: 0,
    netGrossProfit: 0,
    collectionsByMethod: [],
    collectionsTotal: 0,
    ...overrides,
  };
}

function report(
  overrides: {
    summary?: Partial<ProfitSummary>;
    rows?: ProfitReport["rows"];
    products?: ProfitReport["products"];
  } = {},
): ProfitReport {
  return {
    summary: summary(overrides.summary),
    rows: overrides.rows ?? [],
    products: overrides.products ?? [],
  };
}

function product(
  overrides: Partial<ProfitProductRow> & Pick<ProfitProductRow, "itemId">,
): ProfitProductRow {
  return {
    name: overrides.itemId,
    baseUnit: "kg",
    quantityBase: 0,
    revenue: 0,
    costOfGoods: 0,
    grossProfit: 0,
    marginPercent: null,
    ...overrides,
  };
}

function insight(
  current: Partial<ProfitSummary>,
  previous: Partial<ProfitSummary> | null,
  currentProducts: ProfitProductRow[] = [],
  previousProducts: ProfitProductRow[] = [],
): ReturnType<typeof homeInsight> {
  return homeInsight(
    report({ summary: current, products: currentProducts }),
    previous === null
      ? null
      : report({ summary: previous, products: previousProducts }),
  );
}

describe("homePeriods", () => {
  it("selects seven Addis days and the seven before them", () => {
    expect(homePeriods("7d", "2026-11-19")).toEqual({
      key: "7d",
      days: 7,
      current: { from: "2026-11-13", to: "2026-11-19" },
      previous: { from: "2026-11-06", to: "2026-11-12" },
    });
  });

  it("selects thirty Addis days and the thirty before them", () => {
    expect(homePeriods("30d", "2026-11-19")).toEqual({
      key: "30d",
      days: 30,
      current: { from: "2026-10-21", to: "2026-11-19" },
      previous: { from: "2026-09-21", to: "2026-10-20" },
    });
  });

  it("uses the same number of days before the month start", () => {
    expect(homePeriods("month", "2026-11-19")).toEqual({
      key: "month",
      days: 19,
      current: { from: "2026-11-01", to: "2026-11-19" },
      previous: { from: "2026-10-13", to: "2026-10-31" },
    });
  });

  it("handles a month boundary and a one-day month window", () => {
    expect(homePeriods("month", "2026-03-01")).toEqual({
      key: "month",
      days: 1,
      current: { from: "2026-03-01", to: "2026-03-01" },
      previous: { from: "2026-02-28", to: "2026-02-28" },
    });
  });

  it("handles a year boundary for the previous month window", () => {
    expect(homePeriods("month", "2026-01-05")).toEqual({
      key: "month",
      days: 5,
      current: { from: "2026-01-01", to: "2026-01-05" },
      previous: { from: "2025-12-27", to: "2025-12-31" },
    });
  });

  it("follows the Addis day at the 21:00 UTC midnight edge", () => {
    const today = addisToday(new Date("2026-11-18T21:00:00Z"));

    expect(today).toBe("2026-11-19");
    expect(homePeriods("7d", today).current).toEqual({
      from: "2026-11-13",
      to: "2026-11-19",
    });
  });

  it("builds a day-grouped report query", () => {
    expect(
      homeProfitQuery({ from: "2026-11-13", to: "2026-11-19" }),
    ).toBe("from=2026-11-13&to=2026-11-19&groupBy=day");
  });
});

describe("homePercentChange", () => {
  it("returns a signed percent against a positive previous value", () => {
    expect(homePercentChange(120, 100)).toEqual({
      kind: "change",
      percent: 20,
    });
    expect(homePercentChange(80, 100)).toEqual({
      kind: "change",
      percent: -20,
    });
  });

  it("marks a zero previous value as new, never Infinity", () => {
    expect(homePercentChange(50, 0)).toEqual({ kind: "new" });
    expect(homePercentChange(0, 0)).toEqual({
      kind: "change",
      percent: 0,
    });
  });

  it("marks a missing or unusable previous value as missing", () => {
    expect(homePercentChange(50, null)).toEqual({ kind: "missing" });
    expect(homePercentChange(50, undefined)).toEqual({ kind: "missing" });
    expect(homePercentChange(50, Number.NaN)).toEqual({ kind: "missing" });
    expect(homePercentChange(50, -10)).toEqual({ kind: "missing" });
  });

  it("keeps a broken current value finite", () => {
    expect(homePercentChange(Number.NaN, 100)).toEqual({
      kind: "change",
      percent: -100,
    });
  });
});

describe("buildHomeData", () => {
  const periods = homePeriods("30d", "2026-11-19");

  function realReport(): ProfitReport {
    return report({
      summary: {
        revenue: 1000,
        revenueWithCost: 1000,
        costOfGoods: 644.52,
        grossProfit: 355.48,
        marginPercent: 0.35548,
        costCoveragePercent: 1,
        linesWithoutCost: 0,
        collectionsTotal: 400,
        collectionsByMethod: [
          { method: "MobileMoney", amount: 50 },
          { method: "Cash", amount: 250 },
          { method: "BankTransfer", amount: 100 },
        ],
      },
      products: [
        product({
          itemId: "item-1",
          name: "Cement",
          revenue: 1000,
          costOfGoods: 644.52,
          grossProfit: 355.48,
          marginPercent: 0.35548,
        }),
      ],
    });
  }

  it("keeps API fractions and converts the real numbers correctly", () => {
    const data = buildHomeData(
      realReport(),
      report({
        summary: {
          revenue: 900,
          grossProfit: 340,
          costCoveragePercent: 1,
          collectionsTotal: 380,
        },
      }),
      periods,
    );

    expect(data.kpis.sales.value).toBe(1000);
    expect(data.kpis.grossProfit.value).toBe(355.48);
    expect(data.kpis.collected.value).toBe(400);
    expect(data.kpis.grossProfit.change.kind).toBe("change");
    if (data.kpis.grossProfit.change.kind === "change") {
      expect(data.kpis.grossProfit.change.percent).toBeCloseTo(4.5529, 3);
    }

    expect(data.topProducts[0].marginPercent).toBe(0.35548);
    expect((data.topProducts[0].marginPercent ?? 0) * 100).toBeCloseTo(
      35.548,
      3,
    );
    expect(data.coverage).toEqual({
      percent: 1,
      missingPercent: 0,
      linesWithoutCost: 0,
    });
    expect(data.insight).toBeNull();
  });

  it("returns the five largest products by gross profit", () => {
    const data = buildHomeData(
      report({
        products: [
          product({ itemId: "a", name: "Alpha", grossProfit: 10 }),
          product({ itemId: "b", name: "Bravo", grossProfit: 50 }),
          product({
            itemId: "c",
            name: "Charlie",
            grossProfit: 30,
            marginPercent: null,
          }),
          product({ itemId: "d", name: "Delta", grossProfit: 40 }),
          product({ itemId: "e", name: "Echo", grossProfit: 20 }),
          product({ itemId: "f", name: "Foxtrot", grossProfit: 60 }),
        ],
      }),
      null,
      homePeriods("7d", "2026-11-19"),
    );

    expect(data.topProducts.map((row) => row.itemId)).toEqual([
      "f",
      "b",
      "d",
      "c",
      "e",
    ]);
    expect(data.topProducts).toHaveLength(5);
    expect(data.topProducts[3].marginPercent).toBeNull();
  });

  it("fills every day in the current range, including days without a row", () => {
    const data = buildHomeData(
      report({
        rows: [
          {
            periodStart: "2026-11-17",
            periodLabel: "17 Nov",
            revenue: 200,
            costOfGoods: 120,
            grossProfit: 80,
            marginPercent: 0.4,
          },
          {
            periodStart: "2026-11-19",
            periodLabel: "19 Nov",
            revenue: 100,
            costOfGoods: 60,
            grossProfit: 40,
            marginPercent: 0.4,
          },
          {
            periodStart: "2026-11-12",
            periodLabel: "12 Nov",
            revenue: 999,
            costOfGoods: 0,
            grossProfit: 999,
            marginPercent: 1,
          },
        ],
      }),
      null,
      homePeriods("7d", "2026-11-19"),
    );

    expect(data.daily.map((day) => day.date)).toEqual([
      "2026-11-13",
      "2026-11-14",
      "2026-11-15",
      "2026-11-16",
      "2026-11-17",
      "2026-11-18",
      "2026-11-19",
    ]);
    expect(data.daily).toContainEqual({
      date: "2026-11-17",
      sales: 200,
      grossProfit: 80,
    });
    expect(data.daily).toContainEqual({
      date: "2026-11-18",
      sales: 0,
      grossProfit: 0,
    });
    expect(data.daily).toContainEqual({
      date: "2026-11-19",
      sales: 100,
      grossProfit: 40,
    });
  });

  it("maps collections by method and hides the donut when empty", () => {
    const data = buildHomeData(realReport(), null, periods);

    expect(data.collections).toEqual([
      { method: "Cash", amount: 250 },
      { method: "BankTransfer", amount: 100 },
      { method: "MobileMoney", amount: 50 },
    ]);

    expect(
      buildHomeData(
        report({
          summary: {
            collectionsByMethod: [
              { method: "Cash", amount: 0 },
              { method: "BankTransfer", amount: 25 },
            ],
          },
        }),
        null,
        periods,
      ).collections,
    ).toEqual([{ method: "BankTransfer", amount: 25 }]);

    expect(buildHomeData(report(), null, periods).collections).toBeNull();
  });
});

describe("homeInsight", () => {
  it("puts cost coverage before a margin drop and a profit swing", () => {
    expect(
      insight(
        { costCoveragePercent: 0.85, grossProfit: 200 },
        { costCoveragePercent: 1, grossProfit: 100 },
        [
          product({
            itemId: "item-1",
            name: "Cement",
            grossProfit: 100,
            marginPercent: 0.35,
          }),
        ],
        [
          product({
            itemId: "item-1",
            name: "Cement",
            grossProfit: 80,
            marginPercent: 0.4,
          }),
        ],
      ),
    ).toEqual({
      kind: "costCoverage",
      coveragePercent: 85,
      missingPercent: 15,
    });
  });

  it("puts a top-product margin drop before a profit swing", () => {
    expect(
      insight(
        { costCoveragePercent: 1, grossProfit: 200 },
        { costCoveragePercent: 1, grossProfit: 100 },
        [
          product({
            itemId: "item-1",
            name: "Cement",
            grossProfit: 100,
            marginPercent: 0.35,
          }),
        ],
        [
          product({
            itemId: "item-1",
            name: "Cement",
            grossProfit: 80,
            marginPercent: 0.4,
          }),
        ],
      ),
    ).toEqual({
      kind: "productMarginDrop",
      itemId: "item-1",
      productName: "Cement",
      points: 5,
    });
  });

  it("reports a gross-profit swing of 10% or more", () => {
    expect(
      insight(
        { costCoveragePercent: 1, grossProfit: 112 },
        { costCoveragePercent: 1, grossProfit: 100 },
      ),
    ).toEqual({
      kind: "grossProfitChange",
      direction: "up",
      percent: 12,
    });

    expect(
      insight(
        { costCoveragePercent: 1, grossProfit: 88 },
        { costCoveragePercent: 1, grossProfit: 100 },
      ),
    ).toEqual({
      kind: "grossProfitChange",
      direction: "down",
      percent: -12,
    });
  });

  it("returns null when nothing qualifies", () => {
    expect(
      insight(
        { costCoveragePercent: 1, grossProfit: 109.9 },
        { costCoveragePercent: 1, grossProfit: 100 },
      ),
    ).toBeNull();

    expect(
      insight(
        { costCoveragePercent: 0.9, grossProfit: 100 },
        { costCoveragePercent: 0.9, grossProfit: 100 },
      ),
    ).toBeNull();

    expect(
      insight(
        { costCoveragePercent: null, grossProfit: 100 },
        { costCoveragePercent: 1, grossProfit: 100 },
      ),
    ).toBeNull();

    expect(
      insight(
        { costCoveragePercent: 1, grossProfit: 100 },
        null,
      ),
    ).toBeNull();
  });

  it("ignores a margin drop smaller than five points", () => {
    expect(
      insight(
        { costCoveragePercent: 1, grossProfit: 100 },
        { costCoveragePercent: 1, grossProfit: 100 },
        [
          product({
            itemId: "item-1",
            name: "Cement",
            grossProfit: 100,
            marginPercent: 0.351,
          }),
        ],
        [
          product({
            itemId: "item-1",
            name: "Cement",
            grossProfit: 100,
            marginPercent: 0.4,
          }),
        ],
      ),
    ).toBeNull();
  });
});

describe("home range query", () => {
  it("defaults to 30 days and accepts only real ranges", () => {
    expect(parseHomeRange(undefined)).toBe("30d");
    expect(parseHomeRange("nonsense")).toBe("30d");
    expect(parseHomeRange(["month"])).toBe("30d");
    expect(parseHomeRange("7d")).toBe("7d");
    expect(parseHomeRange("30d")).toBe("30d");
    expect(parseHomeRange("month")).toBe("month");
  });
});

describe("settleHomeReports", () => {
  it("keeps the fulfilled report when the other one fails", async () => {
    const currentReport = report({ summary: { grossProfit: 50 } });
    const failed = Promise.reject<ProfitReport>(
      new Error("profit report failed"),
    );
    const [current, previous] = await Promise.allSettled([
      Promise.resolve(currentReport),
      failed,
    ] as const);

    expect(settleHomeReports(current, previous)).toEqual({
      current: { status: "ok", report: currentReport },
      previous: { status: "error" },
    });
  });
});
