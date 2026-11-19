import { describe, expect, it } from "vitest";
import {
  costPerUnit,
  previewBulkPrices,
  priceColumnsForRole,
  type PriceRow,
} from "../lib/prices";
import { ROLES } from "../lib/roles";

function row(overrides: Partial<PriceRow> = {}): PriceRow {
  return {
    key: "item-1::kg",
    itemId: "item-1",
    name: "Cement",
    baseUnit: "kg",
    unitName: "kg",
    factorToBase: 1,
    price: 10,
    updatedAt: null,
    averageCostPerUnit: null,
    lastCostPerUnit: null,
    ...overrides,
  };
}

describe("cost per selling unit", () => {
  it("converts the base cost to the selected unit", () => {
    expect(costPerUnit(1234.5678, 50)).toBe("61,728.39");
    expect(costPerUnit(100, 50)).toBe("5,000");
    expect(costPerUnit(100, 1)).toBe("100");
  });

  it("returns no value when the cost or factor is unknown", () => {
    expect(costPerUnit(null, 50)).toBeNull();
    expect(costPerUnit(100, null)).toBeNull();
    expect(costPerUnit(100, 0)).toBeNull();
  });
});

describe("bulk price preview", () => {
  it("rounds a percent change to integer cents", () => {
    const preview = previewBulkPrices(
      [row({ price: 10.05 })],
      new Set(["item-1::kg"]),
      "percent",
      "10",
    );

    expect(preview).toHaveLength(1);
    expect(preview[0].newPrice).toBe(11.06);
  });

  it("changes every priced unit of the selected product by percent", () => {
    const rows = [
      row({ key: "a::kg", itemId: "a", price: 10.05 }),
      row({
        key: "a::bag",
        itemId: "a",
        unitName: "bag",
        factorToBase: 50,
        price: 100.5,
      }),
      row({ key: "b::kg", itemId: "b", name: "Sand", price: 2.5 }),
    ];

    const preview = previewBulkPrices(
      rows,
      new Set(["a::kg"]),
      "percent",
      "10",
    );

    expect(
      preview.map((change) => [change.key, change.newPrice]),
    ).toEqual([
      ["a::kg", 11.06],
      ["a::bag", 110.55],
    ]);
  });

  it("rounds a set price to integer cents and leaves zero prices out of percent mode", () => {
    const rows = [
      row({ key: "a::kg", price: 4 }),
      row({ key: "a::bag", unitName: "bag", price: null }),
    ];

    expect(
      previewBulkPrices(rows, new Set(["a::kg"]), "set", "1.005")[0].newPrice,
    ).toBe(1.01);

    const percent = previewBulkPrices(
      rows,
      new Set(["a::kg"]),
      "percent",
      "-50",
    );
    expect(percent).toHaveLength(1);
    expect(percent[0].newPrice).toBe(2);
  });
});

describe("price list cost columns", () => {
  it("shows cost and margin columns only to the Owner", () => {
    const owner = priceColumnsForRole(ROLES.owner);
    expect(owner).toContain("averageCost");
    expect(owner).toContain("margin");
    expect(owner).toContain("lastCost");

    for (const role of [ROLES.accountant, ROLES.sales, ROLES.warehouse]) {
      const columns = priceColumnsForRole(role);
      expect(columns).not.toContain("averageCost");
      expect(columns).not.toContain("margin");
      expect(columns).not.toContain("lastCost");
    }
  });
});
