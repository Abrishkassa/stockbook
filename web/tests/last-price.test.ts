import { describe, expect, it } from "vitest";
import type { ItemListItem, LastPrice } from "../lib/api/types";
import {
  lastPriceForItem,
  lastPriceNote,
  lastPriceSuggestion,
  priceInputValue,
  unitForLastPrice,
} from "../lib/sale";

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

function price(overrides: Partial<LastPrice> = {}): LastPrice {
  return {
    itemId: cement.id,
    unitName: "bag",
    unitPrice: 700,
    customerId: "customer-1",
    forCustomer: true,
    issuedAt: "2026-10-26T10:00:00Z",
    ...overrides,
  };
}

describe("sale last-price suggestion", () => {
  it("finds the effective price for an item", () => {
    expect(lastPriceForItem([price()], cement.id)?.unitPrice).toBe(700);
    expect(lastPriceForItem([price()], "missing")).toBeNull();
  });

  it("matches a historical unit to the item without case drift", () => {
    expect(unitForLastPrice(cement, price())).toBe("bag");
    expect(unitForLastPrice(cement, price({ unitName: "BAG" }))).toBe("bag");
    expect(unitForLastPrice(cement, price({ unitName: "crate" }))).toBeNull();
  });

  it("uses the required customer copy", () => {
    expect(lastPriceNote(cement, price())).toBe(
      "Last price for this customer: 700.00 per bag",
    );
  });

  it("uses the fallback copy when the source is another customer", () => {
    expect(lastPriceNote(cement, price({ forCustomer: false }))).toBe(
      "Last price to anyone: 700.00 per bag",
    );
  });

  it("hides the note when the item no longer sells in that unit", () => {
    expect(unitForLastPrice(cement, price({ unitName: "crate" }))).toBeNull();
    expect(
      lastPriceNote(cement, price({ unitName: "crate" })),
    ).toBeNull();
  });

  it("puts the exact decimal into the editable price input", () => {
    expect(priceInputValue(price({ unitPrice: 700 }))).toBe("700");
    expect(priceInputValue(price({ unitPrice: 700.125 }))).toBe("700.125");
  });

  it("prefills the line unit and editable price together", () => {
    expect(lastPriceSuggestion(cement, price())).toEqual({
      unit: "bag",
      unitPrice: "700",
    });
  });

  it("does not prefill a unit the item no longer sells", () => {
    expect(
      lastPriceSuggestion(cement, price({ unitName: "crate" })),
    ).toBeNull();
  });
});
