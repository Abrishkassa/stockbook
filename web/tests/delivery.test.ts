import { describe, expect, it } from "vitest";
import type { ItemListItem } from "../lib/api/types";
import {
  deliveryFinancialFieldsVisible,
  deliveryLinePreview,
  deliveryTotals,
  validateDeliveryValues,
  type DeliveryFormValues,
  type DeliveryLineValues,
} from "../lib/delivery";
import { ROLES } from "../lib/roles";

const item: ItemListItem = {
  id: "cement",
  name: "Cement",
  sku: "CEM",
  baseUnit: "kg",
  reorderLevel: 0,
  balance: 1000,
  isLow: false,
  sellingUnits: [{ unitName: "bag", factorToBase: 50 }],
};

function line(overrides: Partial<DeliveryLineValues> = {}): DeliveryLineValues {
  return {
    itemId: "cement",
    quantity: "2",
    unit: "bag",
    unitCost: "",
    sellingPrice: "",
    updatePrice: false,
    ...overrides,
  };
}

function form(...lines: DeliveryLineValues[]): DeliveryFormValues {
  return { supplierName: "Supplier A", documentRef: "DN-1", lines };
}

describe("delivery validation", () => {
  it("allows a line without a cost and leaves it pending", () => {
    const result = validateDeliveryValues(form(line()), [item], true);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.lines[0]).toMatchObject({
        quantity: 2,
        unit: "bag",
        unitCost: null,
        sellingPrice: null,
        updatePrice: false,
      });
    }
  });

  it("requires a positive quantity", () => {
    const blank = validateDeliveryValues(
      form(line({ quantity: "" })),
      [item],
      true,
    );
    const zero = validateDeliveryValues(
      form(line({ quantity: "0" })),
      [item],
      true,
    );

    expect(blank.ok).toBe(false);
    if (!blank.ok) expect(blank.issues[0].path).toBe("lines.0.quantity");
    expect(zero.ok).toBe(false);
    if (!zero.ok) {
      expect(zero.issues[0].path).toBe("lines.0.quantity");
    }
  });

  it("rejects invalid units, costs and a checked price without a value", () => {
    const unit = validateDeliveryValues(
      form(line({ unit: "box" })),
      [item],
      true,
    );
    const cost = validateDeliveryValues(
      form(line({ unitCost: "1.234" })),
      [item],
      true,
    );
    const price = validateDeliveryValues(
      form(line({ updatePrice: true, sellingPrice: "" })),
      [item],
      true,
    );

    expect(unit.ok).toBe(false);
    expect(cost.ok).toBe(false);
    expect(price.ok).toBe(false);
  });

  it("drops financial values for Warehouse and requires at least one line", () => {
    const warehouse = validateDeliveryValues(
      form(
        line({
          unitCost: "999",
          sellingPrice: "1200",
          updatePrice: true,
        }),
      ),
      [item],
      false,
    );
    const empty = validateDeliveryValues(form(), [item], false);

    expect(warehouse.ok).toBe(true);
    if (warehouse.ok) {
      expect(warehouse.data.lines[0]).toMatchObject({
        unitCost: null,
        sellingPrice: null,
        updatePrice: false,
      });
    }
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.issues[0].path).toBe("lines");
  });

  it("shows financial fields only to the Owner", () => {
    expect(deliveryFinancialFieldsVisible(ROLES.owner)).toBe(true);
    expect(deliveryFinancialFieldsVisible(ROLES.accountant)).toBe(false);
    expect(deliveryFinancialFieldsVisible(ROLES.sales)).toBe(false);
    expect(deliveryFinancialFieldsVisible(ROLES.warehouse)).toBe(false);
  });
});

describe("delivery line and total math", () => {
  it("converts the quantity to base units and keeps money in integer cents", () => {
    const preview = deliveryLinePreview(
      line({ unitCost: "100.25", sellingPrice: "120" }),
      item,
    );

    expect(preview.quantityBase).toBe("100 kg");
    expect(preview.totalCents).toBe(20_050n);
    expect(preview.margin?.text).toBe("16%");
  });

  it("adds known line costs and counts the lines whose cost is still pending", () => {
    const totals = deliveryTotals(
      form(
        line({ unitCost: "19.99", quantity: "2.5" }),
        line({ unitCost: "", quantity: "3" }),
      ),
      [item],
    );

    expect(totals.totalCents).toBe(4_998n);
    expect(totals.pendingCount).toBe(1);
    expect(totals.hasPendingCost).toBe(true);
  });

  it("rejects an invalid quantity instead of inventing a line total", () => {
    const preview = deliveryLinePreview(
      line({ quantity: "", unitCost: "10" }),
      item,
    );

    expect(preview.totalCents).toBeNull();
    expect(preview.margin).toBeNull();
  });
});
