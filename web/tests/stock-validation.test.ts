import { describe, expect, it } from "vitest";
import type { ItemListItem } from "../lib/api/types";
import {
  adjustStockLimit,
  binCardTypeLabel,
  buildAdjustPreview,
  buildReceivePreview,
  emptyAdjustForm,
  emptyItemForm,
  emptyReceiveForm,
  filterItems,
  formatStockChange,
  validateAdjustValues,
  validateItemForm,
  validateReceiveValues,
} from "../lib/stock";
import { formatQuantityMilli } from "../lib/sale-math";

const cement: ItemListItem = {
  id: "item-cement",
  name: "Cement 50kg",
  sku: "CEM-50",
  baseUnit: "kg",
  reorderLevel: 100,
  balance: 1850,
  isLow: false,
  sellingUnits: [
    { unitName: "bag", factorToBase: 50 },
    { unitName: "pallet", factorToBase: 1000 },
  ],
};

const tiles: ItemListItem = {
  id: "item-tiles",
  name: "Tiles 60x60",
  sku: "TIL-60",
  baseUnit: "m2",
  reorderLevel: 20,
  balance: 85.6,
  isLow: true,
  sellingUnits: [{ unitName: "box", factorToBase: 1.44 }],
};

describe("stock search and unit display", () => {
  it("matches name, code, base unit and selling unit without case", () => {
    expect(filterItems([cement, tiles], "")).toEqual([cement, tiles]);
    expect(filterItems([cement, tiles], "cem-50")).toEqual([cement]);
    expect(filterItems([cement, tiles], "PALLET")).toEqual([cement]);
    expect(filterItems([cement, tiles], "m2")).toEqual([tiles]);
    expect(filterItems([cement, tiles], "missing")).toEqual([]);
  });

  it("formats signed movements with an explicit plus for stock in", () => {
    expect(formatStockChange(12.5)).toBe("+12.5");
    expect(formatStockChange(-3)).toBe("-3");
    expect(formatStockChange(0)).toBe("0");
  });

  it("uses plain-language bin-card labels", () => {
    expect(binCardTypeLabel(1, 5)).toBe("Stock received");
    expect(binCardTypeLabel(2, -2)).toBe("Sold");
    expect(binCardTypeLabel(3, 4)).toBe("Stock added");
    expect(binCardTypeLabel(3, -4)).toBe("Stock removed");
    expect(binCardTypeLabel(4, 2)).toBe("Sale voided — stock returned");
  });
});

describe("item form validation", () => {
  it("accepts a complete item and skips an untouched selling-unit row", () => {
    const result = validateItemForm({
      ...emptyItemForm(),
      name: "  Cement 50kg ",
      sku: " CEM-50 ",
      baseUnit: " kg ",
      reorderLevel: "100",
      sellingUnits: [
        { unitName: "bag", factorToBase: "50" },
        { unitName: "", factorToBase: "" },
      ],
    });

    expect(result).toEqual({
      ok: true,
      data: {
        name: "Cement 50kg",
        sku: "CEM-50",
        baseUnit: "kg",
        reorderLevel: 100,
        sellingUnits: [{ unitName: "bag", factorToBase: 50 }],
      },
    });
  });

  it("requires a name, base unit and valid reorder level", () => {
    const result = validateItemForm(emptyItemForm());
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("Expected validation to fail.");
    expect(result.issues.map((issue) => issue.path)).toEqual([
      "name",
      "baseUnit",
    ]);

    const negative = validateItemForm({
      ...emptyItemForm(),
      name: "Cement",
      baseUnit: "kg",
      reorderLevel: "-1",
    });
    expect(negative.ok).toBe(false);
    if (!negative.ok) {
      expect(negative.issues).toContainEqual({
        path: "reorderLevel",
        message: "Enter zero or more, with up to 3 decimals.",
      });
    }
  });

  it("rejects duplicate, base-unit and non-positive selling units", () => {
    const result = validateItemForm({
      ...emptyItemForm(),
      name: "Cement",
      baseUnit: "kg",
      sellingUnits: [
        { unitName: "bag", factorToBase: "50" },
        { unitName: "BAG", factorToBase: "25" },
        { unitName: "kg", factorToBase: "1" },
        { unitName: "pallet", factorToBase: "0" },
        { unitName: "", factorToBase: "10" },
      ],
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues).toContainEqual({
        path: "sellingUnits.1.unitName",
        message: "This selling unit is listed more than once.",
      });
      expect(result.issues).toContainEqual({
        path: "sellingUnits.2.unitName",
        message: "A selling unit cannot use the base unit name.",
      });
      expect(result.issues).toContainEqual({
        path: "sellingUnits.3.factorToBase",
        message: "Enter a positive factor with up to 6 decimals.",
      });
      expect(result.issues).toContainEqual({
        path: "sellingUnits.4.unitName",
        message: "Enter a unit name or remove this row.",
      });
    }
  });
});

describe("receive and adjust validation", () => {
  it("converts a received selling unit to base stock", () => {
    const values = {
      ...emptyReceiveForm(cement),
      quantity: "2.5",
      unit: "bag",
      note: "  Truck 14  ",
    };
    const result = validateReceiveValues(values, [cement]);

    expect(result).toEqual({
      ok: true,
      data: {
        itemId: cement.id,
        quantity: 2.5,
        unit: "bag",
        note: "Truck 14",
      },
    });

    const preview = buildReceivePreview(cement, "2.5", "bag");
    expect(preview?.nowMilli).toBe(1_850_000n);
    expect(preview?.afterMilli).toBe(1_975_000n);
    expect(
      preview ? formatQuantityMilli(preview.afterMilli) : null,
    ).toBe("1,975");
  });

  it("requires a known item, unit and positive quantity", () => {
    const missing = validateReceiveValues(
      { ...emptyReceiveForm(), quantity: "1", unit: "bag" },
      [cement],
    );
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.issues.map((issue) => issue.path)).toContain("itemId");
    }

    const badUnit = validateReceiveValues(
      { ...emptyReceiveForm(cement), quantity: "1", unit: "box" },
      [cement],
    );
    expect(badUnit.ok).toBe(false);
    if (!badUnit.ok) {
      expect(badUnit.issues.map((issue) => issue.path)).toContain("unit");
    }

    const zero = validateReceiveValues(
      { ...emptyReceiveForm(cement), quantity: "0", unit: "kg" },
      [cement],
    );
    expect(zero.ok).toBe(false);
    if (!zero.ok) {
      expect(zero.issues).toContainEqual({
        path: "quantity",
        message: "Quantity must be more than zero.",
      });
    }
  });

  it("builds a remove adjustment in base units and shows the result", () => {
    const values = {
      ...emptyAdjustForm(cement),
      direction: "remove" as const,
      quantity: "3",
      unit: "bag",
      reason: "damaged bags",
    };
    const result = validateAdjustValues(values, [cement]);

    expect(result).toEqual({
      ok: true,
      data: {
        itemId: cement.id,
        quantity: -3,
        unit: "bag",
        reason: "damaged bags",
      },
    });

    const preview = buildAdjustPreview(cement, "3", "bag", "remove");
    expect(preview?.nowMilli).toBe(1_850_000n);
    expect(preview?.afterMilli).toBe(1_700_000n);
  });

  it("requires a reason and blocks removing more than the balance", () => {
    const missingReason = validateAdjustValues(
      {
        ...emptyAdjustForm(cement),
        quantity: "1",
        reason: " ",
      },
      [cement],
    );
    expect(missingReason.ok).toBe(false);
    if (!missingReason.ok) {
      expect(missingReason.issues).toContainEqual({
        path: "reason",
        message: "Enter a reason for the adjustment.",
      });
    }

    const tooMany = validateAdjustValues(
      {
        ...emptyAdjustForm(cement),
        direction: "remove",
        quantity: "40",
        unit: "bag",
        reason: "damaged",
      },
      [cement],
    );
    expect(tooMany.ok).toBe(false);
    if (!tooMany.ok) {
      expect(tooMany.issues).toContainEqual({
        path: "quantity",
        message: "Only 1,850 kg available",
      });
    }

    const limit = adjustStockLimit(cement, "40", "bag", "remove");
    expect(limit?.availableMilli).toBe(1_850_000n);
    expect(limit?.message).toBe("Only 1,850 kg available");
    expect(adjustStockLimit(cement, "37", "bag", "remove")).toBeNull();
    expect(adjustStockLimit(cement, "40", "bag", "add")).toBeNull();

    const preview = buildAdjustPreview(cement, "40", "bag", "remove");
    expect(preview?.afterMilli).toBe(0n);
  });

  it("handles a fractional selling-unit factor exactly", () => {
    const preview = buildAdjustPreview(tiles, "3", "box", "add");
    expect(preview?.nowMilli).toBe(85_600n);
    expect(preview?.afterMilli).toBe(89_920n);
  });
});
