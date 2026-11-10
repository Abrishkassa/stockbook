import { describe, expect, it } from "vitest";
import type { CustomerSummary, ItemListItem } from "../lib/api/types";
import {
  buildSalePreview,
  factorForUnit,
  insufficientStockDetails,
  stockLimitMessage,
  unitsForItem,
  validateSaleValues,
  type SaleFormValues,
  type SaleLineValues,
  type SaleValidationResult,
} from "../lib/sale";
import { formatCentsEtb } from "../lib/sale-math";

const cement: ItemListItem = {
  id: "item-cement",
  name: "Cement 50kg",
  sku: "CEM-50",
  baseUnit: "kg",
  reorderLevel: 100,
  balance: 1850,
  isLow: false,
  sellingUnits: [{ unitName: "bag", factorToBase: 50 }],
};

const tiles: ItemListItem = {
  id: "item-tiles",
  name: "Tiles 60x60",
  sku: "TIL-60",
  baseUnit: "m2",
  reorderLevel: 20,
  balance: 85.6,
  isLow: false,
  sellingUnits: [{ unitName: "box", factorToBase: 1.44 }],
};

const customer: CustomerSummary = {
  id: "customer-abebe",
  name: "Abebe Construction",
  phone: "0911000000",
  creditLimit: 50000,
  balanceOwed: 11499,
  overdue: 0,
  customerCredit: 0,
  lastPaymentAt: null,
};

function cementLine(overrides: Partial<SaleLineValues> = {}): SaleLineValues {
  return {
    itemId: cement.id,
    itemQuery: cement.name,
    unit: "bag",
    quantity: "2",
    unitPrice: "650",
    ...overrides,
  };
}

function values(
  overrides: Partial<SaleFormValues> = {},
): SaleFormValues {
  return {
    type: "Cash",
    customerId: "",
    lines: [cementLine()],
    ...overrides,
  };
}

function issuesOf(result: SaleValidationResult) {
  if (result.ok) throw new Error("Expected validation to fail.");
  return result.issues;
}

describe("unit conversion", () => {
  it("lists the base unit first and includes selling units", () => {
    expect(unitsForItem(cement)).toEqual(["kg", "bag"]);
    expect(unitsForItem(tiles)).toEqual(["m2", "box"]);
  });

  it("finds the conversion factor by unit name", () => {
    expect(factorForUnit(cement, "kg")).toBe(1);
    expect(factorForUnit(cement, "bag")).toBe(50);
    expect(factorForUnit(cement, "BAG")).toBe(50);
    expect(factorForUnit(cement, "box")).toBeNull();
  });
});

describe("validateSaleValues", () => {
  it("accepts a cash sale and clears an accidental customer", () => {
    const result = validateSaleValues(
      values({ customerId: customer.id }),
      [cement],
      [customer],
    );

    expect(result).toEqual({
      ok: true,
      data: {
        type: "Cash",
        customerId: null,
        paymentMethod: "Cash",
        receivingAccountId: null,
        paymentReference: null,
        lines: [
          { itemId: cement.id, unit: "bag", quantity: 2, unitPrice: 650 },
        ],
      },
    });
  });

  it("does not send a stale receiving account on physical cash", () => {
    const result = validateSaleValues(
      values({
        paymentMethod: "Cash",
        receivingAccountId: "bank-1",
      }),
      [cement],
      [customer],
      [],
    );

    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data.receivingAccountId).toBeNull();
  });

  it("accepts a credit sale with a known customer", () => {
    const result = validateSaleValues(
      values({ type: "Credit", customerId: customer.id }),
      [cement],
      [customer],
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.type).toBe("Credit");
      expect(result.data.customerId).toBe(customer.id);
    }
  });

  it("requires a customer for credit", () => {
    const result = validateSaleValues(
      values({ type: "Credit" }),
      [cement],
      [customer],
    );

    expect(issuesOf(result)).toContainEqual({
      path: "customerId",
      message: "Choose a customer for a credit sale.",
    });
  });

  it("requires at least one line", () => {
    expect(issuesOf(validateSaleValues(values({ lines: [] }), [cement], []))).toEqual([
      { path: "lines", message: "Add at least one product." },
    ]);
  });

  it("requires an item and a valid unit", () => {
    const missingItem = issuesOf(
      validateSaleValues(
        values({ lines: [cementLine({ itemId: "", itemQuery: "" })] }),
        [cement],
        [],
      ),
    );
    expect(missingItem.map((issue) => issue.path)).toContain("lines.0.itemId");

    const badUnit = issuesOf(
      validateSaleValues(
        values({ lines: [cementLine({ unit: "box" })] }),
        [cement],
        [],
      ),
    );
    expect(badUnit.map((issue) => issue.path)).toContain("lines.0.unit");
  });

  it("requires a positive quantity with at most three decimals", () => {
    const zero = issuesOf(
      validateSaleValues(
        values({ lines: [cementLine({ quantity: "0.000" })] }),
        [cement],
        [],
      ),
    );
    expect(zero).toContainEqual({
      path: "lines.0.quantity",
      message: "Quantity must be more than zero.",
    });

    const tooPrecise = issuesOf(
      validateSaleValues(
        values({ lines: [cementLine({ quantity: "1.2345" })] }),
        [cement],
        [],
      ),
    );
    expect(tooPrecise).toContainEqual({
      path: "lines.0.quantity",
      message: "Enter a quantity with up to 3 decimals.",
    });
  });

  it("requires a zero-or-more price with at most four decimals", () => {
    const negative = issuesOf(
      validateSaleValues(
        values({ lines: [cementLine({ unitPrice: "-1" })] }),
        [cement],
        [],
      ),
    );
    expect(negative.map((issue) => issue.path)).toContain("lines.0.unitPrice");

    const tooPrecise = issuesOf(
      validateSaleValues(
        values({ lines: [cementLine({ unitPrice: "1.23456" })] }),
        [cement],
        [],
      ),
    );
    expect(tooPrecise.map((issue) => issue.path)).toContain(
      "lines.0.unitPrice",
    );

    const free = validateSaleValues(
      values({ lines: [cementLine({ unitPrice: "0" })] }),
      [cement],
      [],
    );
    expect(free.ok).toBe(true);
  });
});

describe("buildSalePreview", () => {
  it("adds decimal line totals and stock in integer units", () => {
    const preview = buildSalePreview(
      values({
        lines: [
          cementLine({ quantity: "1", unitPrice: "650" }),
          cementLine({ quantity: "0.5", unitPrice: "650" }),
        ],
      }),
      [cement],
    );

    expect(preview.totalCents).toBe(97_500n);
    expect(formatCentsEtb(preview.totalCents)).toBe("975.00 ETB");
    expect(preview.completeLines).toBe(2);
    expect(preview.requestedByItem.get(cement.id)).toBe(75_000n);
    expect(preview.lines.map((line) => line.stockLeftMilli)).toEqual([
      35_500n,
      35_500n,
    ]);
    expect(preview.stockLimits).toEqual([]);
    expect(preview.stockLimitLines).toEqual([]);
  });

  it("blocks a sale that asks for more than the base-unit balance", () => {
    const preview = buildSalePreview(
      values({ lines: [cementLine({ quantity: "40" })] }),
      [cement],
    );

    expect(preview.requestedByItem.get(cement.id)).toBe(2_000_000n);
    expect(preview.lines[0]?.stockLeftMilli).toBe(-3000n);
    expect(preview.stockLimits).toEqual([
      {
        item: cement,
        requestedBaseMilli: 2_000_000n,
        availableBaseMilli: 1_850_000n,
        lineIndexes: [0],
      },
    ]);
    expect(preview.stockLimitLines).toEqual([0]);
    expect(stockLimitMessage(cement, 1_850_000n, "bag")).toBe(
      "Only 1,850 kg available (37 bag)",
    );
  });

  it("sums the same product across lines in base units", () => {
    const preview = buildSalePreview(
      values({
        lines: [
          cementLine({ quantity: "20" }),
          cementLine({ quantity: "20", unitPrice: "600" }),
        ],
      }),
      [cement],
    );

    expect(preview.requestedByItem.get(cement.id)).toBe(2_000_000n);
    expect(preview.stockLimits).toHaveLength(1);
    expect(preview.stockLimits[0]?.requestedBaseMilli).toBe(2_000_000n);
    expect(preview.stockLimitLines).toEqual([0, 1]);
  });

  it("allows exactly the available balance", () => {
    const preview = buildSalePreview(
      values({ lines: [cementLine({ quantity: "37" })] }),
      [cement],
    );

    expect(preview.requestedByItem.get(cement.id)).toBe(1_850_000n);
    expect(preview.stockLimits).toEqual([]);
    expect(preview.stockLimitLines).toEqual([]);
  });

  it("formats the available base and selling-unit quantities", () => {
    expect(stockLimitMessage(cement, 138_000n, "bag")).toBe(
      "Only 138 kg available (2.76 bag)",
    );
    expect(stockLimitMessage(cement, 138_000n, "kg")).toBe(
      "Only 138 kg available",
    );
    expect(stockLimitMessage(cement, 0n, "bag")).toBe("Out of stock");
  });

  it("handles a fractional selling-unit factor", () => {
    const preview = buildSalePreview(
      values({
        lines: [cementLine({ itemId: tiles.id, itemQuery: tiles.name, unit: "box", quantity: "3", unitPrice: "1200" })],
      }),
      [tiles],
    );

    expect(preview.requestedByItem.get(tiles.id)).toBe(4320n);
    expect(preview.lines[0]?.stockLeftMilli).toBe(56_444n);
    expect(preview.totalCents).toBe(360_000n);
    expect(preview.stockLimits).toEqual([]);
  });

  it("keeps only complete 409 details", () => {
    const detail = {
      itemId: cement.id,
      name: cement.name,
      requested: 40,
      available: 37,
      baseUnit: "bag",
    };

    expect(insufficientStockDetails([detail, { itemId: "bad" }])).toEqual([
      detail,
    ]);
    expect(insufficientStockDetails([{ itemId: "bad" }])).toBeNull();
    expect(insufficientStockDetails(null)).toBeNull();
  });

  it("does not mark incomplete lines as complete", () => {
    const preview = buildSalePreview(
      values({ lines: [cementLine({ quantity: "", unitPrice: "" })] }),
      [cement],
    );

    expect(preview.completeLines).toBe(0);
    expect(preview.totalCents).toBe(0n);
    expect(preview.lines[0]?.stockLeftMilli).toBeNull();
  });
});
