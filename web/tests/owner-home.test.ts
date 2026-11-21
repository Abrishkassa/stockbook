import { describe, expect, it } from "vitest";
import type {
  CustomerSummary,
  DailySummary,
  ProfitProductRow,
  ProfitReport,
  ProfitSummary,
} from "../lib/api/types";
import { homePeriods, type HomeReportResult } from "../lib/home";
import {
  homeChangeText,
  homeRangeHref,
  ownerChartPoints,
  ownerDebt,
  ownerDonutSegments,
  ownerHomeModel,
  ownerInsightText,
  ownerOverdueText,
  ownerProductItems,
  ownerRangeOptions,
  parseHomeRange,
} from "../components/today/owner-home-data";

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

function ok(reportValue: ProfitReport): HomeReportResult {
  return { status: "ok", report: reportValue };
}

function dailySummary(
  overrides: Partial<DailySummary> = {},
): DailySummary {
  return {
    date: "2026-11-19",
    timeZone: "Africa/Addis_Ababa",
    dayStartUtc: "2026-11-18T21:00:00Z",
    dayEndUtc: "2026-11-19T21:00:00Z",
    cashSales: 0,
    creditSales: 0,
    totalSales: 0,
    voids: 0,
    netSales: 0,
    collections: 0,
    collectionsByMethod: [],
    paymentVoids: 0,
    netCollections: 0,
    totalOwed: 0,
    overdue: 0,
    customerCredit: 0,
    aging: {
      days0To30: 0,
      days31To60: 0,
      days61To90: 0,
      over90: 0,
    },
    lowStock: [],
    adjustments: [],
    ...overrides,
  };
}

function customer(
  overrides: Partial<CustomerSummary> & Pick<CustomerSummary, "id">,
): CustomerSummary {
  return {
    name: overrides.id,
    phone: null,
    creditLimit: null,
    balanceOwed: 0,
    overdue: 0,
    customerCredit: 0,
    lastPaymentAt: null,
    ...overrides,
  };
}

const periods = homePeriods("30d", "2026-11-19");

describe("parseHomeRange", () => {
  it("defaults to 30 days for a missing or unusable value", () => {
    expect(parseHomeRange(undefined)).toBe("30d");
    expect(parseHomeRange("")).toBe("30d");
    expect(parseHomeRange("year")).toBe("30d");
    expect(parseHomeRange(["7d", "30d"])).toBe("30d");
  });

  it("accepts only the three real ranges", () => {
    expect(parseHomeRange("7d")).toBe("7d");
    expect(parseHomeRange("30d")).toBe("30d");
    expect(parseHomeRange("month")).toBe("month");
  });

  it("builds link options with the chosen range in the URL", () => {
    expect(homeRangeHref("month")).toBe("/?range=month");
    expect(ownerRangeOptions().map((option) => option.label)).toEqual([
      "7 days",
      "30 days",
      "This month",
    ]);
  });
});

describe("homeChangeText", () => {
  it("writes the arrow, percent and previous window in words", () => {
    expect(homeChangeText({ kind: "change", percent: 12.4 }, 30)).toBe(
      "▲ 12% vs previous 30 days",
    );
    expect(homeChangeText({ kind: "change", percent: -12.4 }, 7)).toBe(
      "▼ 12% vs previous 7 days",
    );
    expect(homeChangeText({ kind: "change", percent: 0 }, 30)).toBe(
      "→ 0% vs previous 30 days",
    );
  });

  it("handles new and missing previous periods without NaN", () => {
    expect(homeChangeText({ kind: "new" }, 30)).toBe(
      "▲ New vs previous 30 days",
    );
    expect(homeChangeText({ kind: "missing" }, 30)).toBe(
      "— vs previous 30 days",
    );
  });
});

describe("ownerHomeModel", () => {
  function realReport(): ProfitReport {
    return report({
      summary: {
        revenue: 1000,
        grossProfit: 355.48,
        costCoveragePercent: 1,
        collectionsTotal: 400,
        collectionsByMethod: [
          { method: "Cash", amount: 250 },
          { method: "BankTransfer", amount: 100 },
          { method: "MobileMoney", amount: 50 },
        ],
      },
      products: [
        product({
          itemId: "cement",
          name: "Cement",
          grossProfit: 355.48,
          marginPercent: 0.35548,
        }),
      ],
    });
  }

  const previous = ok(
    report({
      summary: {
        revenue: 900,
        grossProfit: 340,
        costCoveragePercent: 1,
        collectionsTotal: 380,
      },
    }),
  );

  it("maps the current and previous reports into the three KPI tiles", () => {
    const model = ownerHomeModel(
      { current: ok(realReport()), previous },
      periods,
    );

    expect(model.currentFailed).toBe(false);
    expect(model.previousFailed).toBe(false);
    expect(model.data).not.toBeNull();
    expect(model.tiles.map((tile) => tile.label)).toEqual([
      "Gross profit",
      "Sales",
      "Collected",
    ]);
    expect(model.tiles.map((tile) => tile.value)).toEqual([
      355.48, 1000, 400,
    ]);
    expect(model.tiles[0].changeText).toBe("▲ 5% vs previous 30 days");
    expect(model.tiles[1].changeText).toBe("▲ 11% vs previous 30 days");
    expect(model.tiles[2].changeText).toBe("▲ 5% vs previous 30 days");
  });

  it("keeps the page data when only the previous report fails", () => {
    const model = ownerHomeModel(
      { current: ok(realReport()), previous: { status: "error" } },
      periods,
    );

    expect(model.currentFailed).toBe(false);
    expect(model.previousFailed).toBe(true);
    expect(model.data?.kpis.sales.value).toBe(1000);
    expect(model.data?.daily).toHaveLength(30);
    expect(model.tiles.every((tile) => tile.failed === false)).toBe(true);
    expect(model.tiles[0].changeText).toBe("Could not load");
  });

  it("marks the report-backed tiles failed when the current report fails", () => {
    const model = ownerHomeModel(
      { current: { status: "error" }, previous },
      periods,
    );

    expect(model.currentFailed).toBe(true);
    expect(model.data).toBeNull();
    expect(model.tiles).toHaveLength(3);
    expect(model.tiles.every((tile) => tile.failed)).toBe(true);
    expect(model.tiles.every((tile) => tile.value === null)).toBe(true);
    expect(model.tiles[0].changeText).toBe("Could not load");
  });

  it("turns an empty database into zeros and empty chart data, never NaN", () => {
    const model = ownerHomeModel(
      {
        current: ok(report()),
        previous: ok(report()),
      },
      periods,
    );
    const serialized = JSON.stringify(model);

    expect(serialized).not.toMatch(/NaN|Infinity/);
    expect(model.tiles.map((tile) => tile.value)).toEqual([0, 0, 0]);
    expect(model.tiles[0].changeText).toBe("→ 0% vs previous 30 days");
    expect(model.data?.daily).toHaveLength(30);
    expect(model.data?.daily.every((day) => day.sales === 0)).toBe(true);
    expect(model.data?.topProducts).toEqual([]);
    expect(model.data?.collections).toBeNull();
    expect(ownerDonutSegments(model.data?.collections ?? null)).toEqual([]);
    expect(
      ownerChartPoints(model.data?.daily ?? []).every(
        (point) =>
          Number.isFinite(point.bar) && Number.isFinite(point.line),
      ),
    ).toBe(true);
  });
});

describe("ownerDebt", () => {
  it("counts overdue customers and writes the overdue amount", () => {
    const debt = ownerDebt(
      dailySummary({ totalOwed: 1200, overdue: 400 }),
      [
        customer({ id: "a", balanceOwed: 700, overdue: 100 }),
        customer({ id: "b", balanceOwed: 500, overdue: 300 }),
        customer({ id: "c", balanceOwed: 0, overdue: 0 }),
      ],
    );

    expect(debt).toEqual({
      failed: false,
      owed: 1200,
      overdue: 400,
      customerCount: 2,
    });
    expect(ownerOverdueText(debt)).toBe(
      "Overdue 400.00 ETB · 2 customers",
    );
  });

  it("keeps the count when the summary fails and omits it when customers fail", () => {
    const failedSummary = ownerDebt(
      null,
      [customer({ id: "a", overdue: 100 })],
      true,
    );
    const failedCustomers = ownerDebt(
      dailySummary({ totalOwed: 10, overdue: 4 }),
      null,
    );

    expect(failedSummary.failed).toBe(true);
    expect(failedSummary.overdue).toBeNull();
    expect(failedSummary.customerCount).toBe(1);
    expect(ownerOverdueText(failedCustomers)).toBe("Overdue 4.00 ETB");
  });

  it("never prints NaN for a broken summary", () => {
    const debt = ownerDebt(
      dailySummary({
        totalOwed: Number.NaN,
        overdue: Number.POSITIVE_INFINITY,
      }),
      [],
    );

    expect(debt.owed).toBe(0);
    expect(debt.overdue).toBe(0);
    expect(ownerOverdueText(debt)).toBe("Overdue 0.00 ETB · 0 customers");
  });
});

describe("ownerProductItems", () => {
  it("shows margin percent and marks a margin under five percent", () => {
    const items = ownerProductItems([
      {
        itemId: "a",
        name: "Cement",
        grossProfit: 100,
        marginPercent: 0.35548,
      },
      {
        itemId: "b",
        name: "Sand",
        grossProfit: 50,
        marginPercent: 0.03,
      },
      {
        itemId: "c",
        name: "Nails",
        grossProfit: 20,
        marginPercent: null,
      },
    ]);

    expect(items[0].secondary).toBe("35.5% margin");
    expect(items[0].color).toBeUndefined();
    expect(items[1].secondary).toBe("⚠ 3% margin · low");
    expect(items[1].color).toBe("var(--color-warning-text)");
    expect(items[2].secondary).toBe("No cost yet, margin unavailable");
  });

  it("treats exactly five percent as healthy", () => {
    const [item] = ownerProductItems([
      {
        itemId: "a",
        name: "Cement",
        grossProfit: 100,
        marginPercent: 0.05,
      },
    ]);

    expect(item.secondary).toBe("5% margin");
    expect(item.color).toBeUndefined();
  });
});

describe("ownerInsightText", () => {
  it("writes each insight rule with the strings helper", () => {
    expect(
      ownerInsightText({
        kind: "costCoverage",
        coveragePercent: 85,
        missingPercent: 15,
      }),
    ).toBe("15% of sales have no cost yet; see Pending costs");
    expect(
      ownerInsightText({
        kind: "productMarginDrop",
        itemId: "cement",
        productName: "Cement",
        points: 5,
      }),
    ).toBe("Cement margin fell 5 points vs the previous period.");
    expect(
      ownerInsightText({
        kind: "grossProfitChange",
        direction: "up",
        percent: 12.4,
      }),
    ).toBe("Gross profit is up 12% vs the previous period.");
    expect(
      ownerInsightText({
        kind: "grossProfitChange",
        direction: "down",
        percent: -12.4,
      }),
    ).toBe("Gross profit is down 12% vs the previous period.");
  });

  it("returns null when nothing qualifies", () => {
    expect(ownerInsightText(null)).toBeNull();
  });
});

describe("chart mappings", () => {
  it("labels daily points with Addis short dates", () => {
    expect(
      ownerChartPoints([
        { date: "2026-11-19", sales: 100, grossProfit: 40 },
      ]),
    ).toEqual([{ label: "19 Nov", bar: 100, line: 40 }]);
  });

  it("maps collection methods to readable donut labels", () => {
    expect(
      ownerDonutSegments([
        { method: "Cash", amount: 250 },
        { method: "BankTransfer", amount: 100 },
      ]),
    ).toEqual([
      { label: "Cash", value: 250 },
      { label: "Bank transfer", value: 100 },
    ]);
  });
});
