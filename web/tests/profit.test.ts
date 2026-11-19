import { describe, expect, it } from "vitest";
import type {
  ProfitReport,
  ProfitSummary,
} from "../lib/api/types";
import type { RawSearchParams } from "../lib/history";
import {
  addisMonthStart,
  addisWeekStart,
  buildProfitPath,
  profitHasUnknownMargin,
  profitMarginText,
  profitPercentText,
  profitPeriodColumns,
  profitPeriodRows,
  profitPresetRange,
  profitProductRows,
  profitQueryString,
  readProfitFilters,
  reportExport,
  type ProfitFilters,
} from "../lib/reports";
import { strings } from "../lib/strings";

function paramsOf(path: string): RawSearchParams {
  const query = path.includes("?") ? path.split("?")[1] : "";
  return Object.fromEntries(new URLSearchParams(query).entries());
}

const summary: ProfitSummary = {
  revenue: 1200,
  revenueWithCost: 1000,
  costOfGoods: 800,
  grossProfit: 200,
  marginPercent: 0.2,
  costCoveragePercent: 0.94,
  linesWithoutCost: 1,
  voidedRevenue: 0,
  voidedCost: 0,
  netGrossProfit: 200,
  collectionsByMethod: [],
  collectionsTotal: 500,
};

const report: ProfitReport = {
  summary,
  rows: [
    {
      periodStart: "2026-10-01",
      periodLabel: "2026-10-01",
      revenue: 1200,
      costOfGoods: 800,
      grossProfit: 400,
      marginPercent: 0.3333,
    },
    {
      periodStart: "2026-10-02",
      periodLabel: "2026-10-02",
      revenue: 0.1,
      costOfGoods: 0,
      grossProfit: 0.1,
      marginPercent: null,
    },
  ],
  products: [
    {
      itemId: "item-1",
      name: "Cement",
      baseUnit: "kg",
      quantityBase: 100,
      revenue: 1200,
      costOfGoods: 800,
      grossProfit: 400,
      marginPercent: 0.3333,
    },
  ],
};

describe("profit preset ranges", () => {
  it("uses Monday-start weeks and calendar months", () => {
    expect(addisWeekStart("2026-11-01")).toBe("2026-10-26");
    expect(addisWeekStart("2026-11-02")).toBe("2026-11-02");
    expect(addisMonthStart("2026-02-15")).toBe("2026-02-01");
    expect(profitPresetRange("week", "2026-11-01")).toEqual({
      from: "2026-10-26",
      to: "2026-11-01",
    });
    expect(profitPresetRange("month", "2026-12-31")).toEqual({
      from: "2026-12-01",
      to: "2026-12-31",
    });
    expect(profitPresetRange("today", "2026-12-31")).toEqual({
      from: "2026-12-31",
      to: "2026-12-31",
    });
  });
});

describe("profit filter query round trip", () => {
  const filters: ProfitFilters = {
    preset: "custom",
    from: "2026-10-01",
    to: "2026-10-31",
    groupBy: "week",
    itemIds: ["item-1", "item-2"],
    tab: "product",
    preview: true,
    error: null,
  };

  it("puts every filter in the URL and reads it back unchanged", () => {
    const path = buildProfitPath(filters);

    expect(profitQueryString(filters)).toBe(
      "from=2026-10-01&to=2026-10-31&groupBy=week&itemIds=item-1%2Citem-2",
    );
    expect(readProfitFilters(paramsOf(path), "2026-11-13")).toEqual(filters);
  });

  it("loads nothing until Preview and defaults to today", () => {
    expect(readProfitFilters({}, "2026-11-13")).toEqual({
      preset: "today",
      from: "2026-11-13",
      to: "2026-11-13",
      groupBy: "day",
      itemIds: [],
      tab: "period",
      preview: false,
      error: null,
    });
  });

  it("validates the Addis day range", () => {
    const inverted = readProfitFilters(
      { preset: "custom", from: "2026-10-31", to: "2026-10-01" },
      "2026-11-13",
    );
    const impossible = readProfitFilters(
      { from: "2026-02-30", to: "2026-03-01" },
      "2026-11-13",
    );

    expect(inverted.error).toBe(strings.reports.fromAfterTo);
    expect(impossible.error).toBe(strings.reports.rangeInvalid);
  });
});

describe("profit rows", () => {
  it("formats fractions as percentages and keeps unknown margins empty", () => {
    expect(profitPercentText(0.94)).toBe("94");
    expect(profitPercentText(null)).toBeNull();
    expect(profitMarginText(0.3333)).toBe("33%");
    expect(profitMarginText(null)).toBe("—");

    const rows = profitPeriodRows(report);
    expect(rows[0].cells).toEqual([
      "2026-10-01",
      "1,200.00",
      "800.00",
      "400.00",
      "33%",
    ]);
    expect(rows[1].cells[4]).toBe("—");
    expect(profitHasUnknownMargin(report)).toBe(true);
  });

  it("formats product quantities in base units", () => {
    expect(profitProductRows(report)[0].cells.slice(0, 3)).toEqual([
      "Cement",
      "100 kg",
      "1,200.00",
    ]);
  });

  it("exports every row with the period columns", () => {
    const headers = profitPeriodColumns().map((column) => column.label);
    const exported = reportExport(headers, profitPeriodRows(report));

    expect(exported.rowCount).toBe(2);
    expect(exported.cells).toHaveLength(2);
    expect(exported.copyText).toContain("2026-10-02");
    expect(exported.csv).toContain("2026-10-02");
  });
});
