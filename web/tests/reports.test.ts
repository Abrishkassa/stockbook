import { describe, expect, it } from "vitest";
import type { BinCardEntry, ItemListItem } from "../lib/api/types";
import type { RawSearchParams } from "../lib/history";
import {
  balanceColumns,
  balanceRows,
  balanceStatus,
  binCardReport,
  buildBalancePath,
  buildBinCardPath,
  defaultReportRange,
  filterBalanceItems,
  filterReportRows,
  readBalanceFilters,
  readBinCardFilters,
  readMovementRange,
  reportExport,
  reportTabsForRole,
  sellingUnitConversion,
  sortReportRows,
  toCopyText,
  toCsv,
  validateReportRange,
  type BalanceFilters,
} from "../lib/reports";
import { ROLES } from "../lib/roles";
import { strings } from "../lib/strings";

function item(overrides: Partial<ItemListItem> = {}): ItemListItem {
  return {
    id: "item-1",
    name: "Cement 50kg",
    sku: "CEM-50",
    baseUnit: "kg",
    reorderLevel: 0,
    balance: 0,
    isLow: false,
    sellingUnits: [],
    ...overrides,
  };
}

function entry(overrides: Partial<BinCardEntry> = {}): BinCardEntry {
  return {
    date: "2026-10-20T08:00:00.000Z",
    type: 1,
    change: 10,
    runningBalance: 10,
    reason: null,
    ...overrides,
  };
}

function paramsOf(path: string): RawSearchParams {
  const query = path.includes("?") ? path.split("?")[1] : "";
  return Object.fromEntries(new URLSearchParams(query).entries());
}

describe("selling-unit conversion", () => {
  it("uses the largest clean selling unit", () => {
    expect(
      sellingUnitConversion(
        item({
          balance: 1750,
          sellingUnits: [
            { unitName: "bag", factorToBase: 50 },
            { unitName: "sack", factorToBase: 25 },
          ],
        }),
      ),
    ).toBe("1,750 kg = 35 bag");
  });

  it("shows a dash when no factor divides the balance", () => {
    expect(
      sellingUnitConversion(
        item({
          balance: 1751,
          sellingUnits: [{ unitName: "bag", factorToBase: 50 }],
        }),
      ),
    ).toBe("—");
    expect(sellingUnitConversion(item({ balance: 1750 }))).toBe("—");
    expect(
      sellingUnitConversion(
        item({
          balance: 0,
          sellingUnits: [{ unitName: "bag", factorToBase: 50 }],
        }),
      ),
    ).toBe("—");
  });

  it("ignores a factor of one", () => {
    expect(
      sellingUnitConversion(
        item({ balance: 10, sellingUnits: [{ unitName: "kg2", factorToBase: 1 }] }),
      ),
    ).toBe("—");
  });
});

describe("status pill", () => {
  it("says out of stock, low or OK with words", () => {
    expect(balanceStatus(item({ balance: 0 })).label).toBe("Out of stock");
    expect(balanceStatus(item({ balance: 0 })).tone).toBe("danger");

    const low = balanceStatus(item({ balance: 5, reorderLevel: 10 }));
    expect(low).toEqual({ tone: "warning", label: "Low: reorder 10 kg" });

    expect(balanceStatus(item({ balance: 100, reorderLevel: 10 }))).toEqual({
      tone: "success",
      label: "OK",
    });
  });

  it("treats a zero reorder level as no warning", () => {
    expect(balanceStatus(item({ balance: 1, reorderLevel: 0 })).label).toBe("OK");
  });
});

describe("balance rows", () => {
  const items = [
    item({ id: "a", name: "Cement", balance: 1750, sku: "CEM", sellingUnits: [{ unitName: "bag", factorToBase: 50 }] }),
    item({ id: "b", name: "Sand", balance: 0, sku: null }),
    item({ id: "c", name: "Steel", balance: 4, reorderLevel: 10, sku: "STL" }),
  ];

  const base: BalanceFilters = {
    asOf: "2026-10-30",
    q: "",
    lowOnly: false,
    showZero: false,
    preview: true,
  };

  it("hides zero balances unless asked", () => {
    expect(filterBalanceItems(items, base).map((row) => row.id)).toEqual([
      "a",
      "c",
    ]);
    expect(
      filterBalanceItems(items, { ...base, showZero: true }).map((row) => row.id),
    ).toEqual(["a", "b", "c"]);
  });

  it("filters low stock and text", () => {
    expect(
      filterBalanceItems(items, { ...base, lowOnly: true }).map((row) => row.id),
    ).toEqual(["c"]);
    expect(
      filterBalanceItems(items, { ...base, q: "stl" }).map((row) => row.id),
    ).toEqual(["c"]);
  });

  it("numbers rows and embeds the status pill", () => {
    const rows = balanceRows(filterBalanceItems(items, base));
    expect(rows[0].cells).toEqual([
      "1",
      "CEM",
      "Cement",
      "kg",
      "1,750",
      "1,750 kg = 35 bag",
      "OK",
    ]);
    expect(rows[1].cells[6]).toBe("Low: reorder 10 kg");
    expect(rows[1].tones?.[6]).toBe("warning");
  });

  it("shows the owner-only value at cost column and total row", () => {
    const withCosts = [
      item({ id: "a", name: "Cement", balance: 10, stockValue: 1234.5 }),
      item({ id: "b", name: "Sand", balance: 2, stockValue: null }),
      item({ id: "c", name: "Steel", balance: 1, stockValue: 0.25 }),
    ];

    expect(balanceColumns().map((column) => column.key)).not.toContain(
      "value-at-cost",
    );
    expect(balanceColumns(true).map((column) => column.key)).toContain(
      "value-at-cost",
    );

    const rows = balanceRows(withCosts, true);
    expect(rows[0].cells[6]).toBe("1,234.50 ETB");
    expect(rows[1].cells[6]).toBe("—");
    expect(rows[rows.length - 1].cells[2]).toBe("Total");
    expect(rows[rows.length - 1].cells[6]).toBe("1,234.75 ETB");
    expect(rows[rows.length - 1].emphasis).toBe(true);
    expect(balanceRows(withCosts)[0].cells).toHaveLength(7);
  });
});

describe("bin card opening and closing", () => {
  it("opens from the last row before the range and closes on the last row inside", () => {
    const report = binCardReport(
      [
        entry({ date: "2026-10-01T08:00:00.000Z", change: 100, runningBalance: 100 }),
        entry({ date: "2026-10-10T08:00:00.000Z", change: 20, runningBalance: 120 }),
        entry({ date: "2026-10-20T08:00:00.000Z", change: -5, runningBalance: 115 }),
        entry({ date: "2026-11-02T08:00:00.000Z", change: 10, runningBalance: 125 }),
      ],
      "2026-10-05",
      "2026-10-31",
    );

    expect(report.opening).toBe(100);
    expect(report.closing).toBe(115);
    expect(report.rows).toHaveLength(2);
    expect(report.rows[0].runningBalance).toBe(120);
  });

  it("opens at zero when nothing precedes the range", () => {
    const report = binCardReport(
      [entry({ date: "2026-10-20T08:00:00.000Z", runningBalance: 10 })],
      "2026-10-01",
      "2026-10-31",
    );
    expect(report.opening).toBe(0);
    expect(report.closing).toBe(10);
  });

  it("closes on the opening when the range is empty", () => {
    const report = binCardReport(
      [entry({ date: "2026-10-01T08:00:00.000Z", runningBalance: 7 })],
      "2026-10-10",
      "2026-10-20",
    );
    expect(report.rows).toEqual([]);
    expect(report.opening).toBe(7);
    expect(report.closing).toBe(7);
  });
});

describe("date range", () => {
  it("defaults to the last 30 Addis days", () => {
    expect(defaultReportRange("2026-10-30")).toEqual({
      from: "2026-10-01",
      to: "2026-10-30",
    });
    expect(readMovementRange({}, "2026-10-30")).toEqual({
      from: "2026-10-01",
      to: "2026-10-30",
    });
    expect(readMovementRange({ from: "2026-09-01" }, "2026-10-30")).toEqual({
      from: "2026-09-01",
      to: "2026-10-30",
    });
  });

  it("rejects impossible days and a start after the end", () => {
    expect(validateReportRange("2026-02-30", "2026-03-01")).toBe(
      strings.reports.rangeInvalid,
    );
    expect(validateReportRange("2026-10-27", "2026-10-26")).toBe(
      strings.reports.fromAfterTo,
    );
    expect(validateReportRange("2026-10-26", "2026-10-27")).toBeNull();
  });
});

describe("csv and copy text", () => {
  const headers = ["Item", "Reason"];

  it("starts with a UTF-8 BOM and quotes commas and quotes", () => {
    const csv = toCsv(headers, [
      ["Cement, 50kg", 'Called "boss"'],
      ["Sand", "Plain"],
    ]);

    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain('"Cement, 50kg"');
    expect(csv).toContain('"Called ""boss"""');
    expect(csv.split("\r\n")).toHaveLength(3);
  });

  it("copies tab-separated rows without a BOM", () => {
    const text = toCopyText(headers, [["Cement", "Damage"]]);
    expect(text).toBe("Item\tReason\nCement\tDamage");
    expect(text.startsWith("\uFEFF")).toBe(false);
  });

  it("exports every row even when the screen shows only one page", () => {
    const reportRows = Array.from({ length: 12 }, (_, index) => ({
      cells: [`Item ${index + 1}`, `Reason ${index + 1}`],
    }));
    const page = reportRows.slice(0, 5);
    const exported = reportExport(headers, reportRows);

    expect(page).toHaveLength(5);
    expect(exported.rowCount).toBe(12);
    expect(exported.cells).toHaveLength(12);
    expect(exported.copyText.split("\n")).toHaveLength(13);
    expect(exported.csv.split("\r\n")).toHaveLength(13);
    expect(exported.copyText).toContain("Item 12\tReason 12");
  });
});

describe("search and sort", () => {
  const rows = [
    { cells: ["Cement", "1,750"] },
    { cells: ["Sand", "35"] },
    { cells: ["Steel", "900"] },
  ];

  it("searches every cell without case sensitivity", () => {
    expect(filterReportRows(rows, "SAND").map((row) => row.cells[0])).toEqual([
      "Sand",
    ]);
    expect(filterReportRows(rows, "")).toHaveLength(3);
  });

  it("sorts numbers as numbers and text as text", () => {
    expect(
      sortReportRows(rows, 1, "asc", true).map((row) => row.cells[1]),
    ).toEqual(["35", "900", "1,750"]);
    expect(
      sortReportRows(rows, 1, "desc", true).map((row) => row.cells[1]),
    ).toEqual(["1,750", "900", "35"]);
    expect(
      sortReportRows(rows, 0, "asc", false).map((row) => row.cells[0]),
    ).toEqual(["Cement", "Sand", "Steel"]);
  });
});

describe("query-string round trip", () => {
  it("keeps balance filters after a reload or shared link", () => {
    const filters: BalanceFilters = {
      asOf: "2026-10-30",
      q: "cement 50",
      lowOnly: true,
      showZero: true,
      preview: true,
    };
    expect(readBalanceFilters(paramsOf(buildBalancePath(filters)))).toEqual(
      filters,
    );
  });

  it("keeps bin card filters", () => {
    const filters = {
      itemId: "item-1",
      from: "2026-10-01",
      to: "2026-10-30",
      preview: true,
    };
    expect(
      readBinCardFilters(paramsOf(buildBinCardPath(filters)), "2026-10-30"),
    ).toEqual(filters);
  });

  it("defaults the bin card range when the link has no dates", () => {
    expect(
      readBinCardFilters({ itemId: "item-1" }, "2026-10-30"),
    ).toEqual({
      itemId: "item-1",
      from: "2026-10-01",
      to: "2026-10-30",
      preview: false,
    });
  });
});

describe("report tabs", () => {
  it("hides Movements from Sales but keeps the two read-only reports", () => {
    expect(reportTabsForRole(ROLES.sales).map((tab) => tab.label)).toEqual([
      "Stock balance",
      "Bin card",
    ]);
    expect(reportTabsForRole(ROLES.warehouse)).toHaveLength(3);
    expect(reportTabsForRole(ROLES.owner)).toHaveLength(4);
    expect(reportTabsForRole(ROLES.owner).map((tab) => tab.label)).toContain(
      "Profit",
    );
    expect(reportTabsForRole(ROLES.accountant).map((tab) => tab.label)).not.toContain(
      "Profit",
    );
  });
});
