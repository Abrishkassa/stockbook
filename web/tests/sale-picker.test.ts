import { describe, expect, it } from "vitest";
import type { ItemListItem, LastPrice } from "../lib/api/types";
import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  MIN_PAGE_SIZE,
  addItemToCart,
  atMaxQuantity,
  canReceiveStock,
  cartEnterTarget,
  defaultUnitForItem,
  filterProducts,
  invalidQuantityLineCount,
  pageAfterSearch,
  pageCount,
  pageItems,
  pageRangeText,
  pageSizeForHeight,
  quantityInputValue,
  quantityIsValid,
  quantityNeededMessage,
  requestedBaseMilliForItem,
  saleSaveDisabled,
} from "../lib/sale-picker";
import type { SaleLineValues } from "../lib/sale";

function item(overrides: Partial<ItemListItem> = {}): ItemListItem {
  return {
    id: "item-cement",
    name: "Cement 50kg",
    sku: "CEM-50",
    baseUnit: "kg",
    reorderLevel: 100,
    balance: 1850,
    isLow: false,
    sellingUnits: [{ unitName: "bag", factorToBase: 50 }],
    ...overrides,
  };
}

function price(overrides: Partial<LastPrice> = {}): LastPrice {
  return {
    itemId: "item-cement",
    unitName: "bag",
    unitPrice: 700,
    customerId: null,
    forCustomer: false,
    issuedAt: "2026-10-26T10:00:00Z",
    ...overrides,
  };
}

describe("sale pagination", () => {
  it("counts pages and never goes below one", () => {
    expect(pageCount(31, 10)).toBe(4);
    expect(pageCount(0, 10)).toBe(1);
    expect(pageCount(20, 10)).toBe(2);
  });

  it("writes the range text", () => {
    expect(pageRangeText(1, 10, 31)).toBe("Showing 1-10 of 31");
    expect(pageRangeText(4, 10, 31)).toBe("Showing 31-31 of 31");
    expect(pageRangeText(1, 10, 0)).toBe("Showing 0-0 of 0");
  });

  it("lists every page up to seven and adds ellipses after that", () => {
    expect(pageItems(1, 4)).toEqual([1, 2, 3, 4]);
    expect(pageItems(5, 12)).toEqual([
      1,
      "ellipsis",
      4,
      5,
      6,
      "ellipsis",
      12,
    ]);
    expect(pageItems(1, 12)).toEqual([1, 2, 3, 4, 5, "ellipsis", 12]);
    expect(pageItems(12, 12)).toEqual([
      1,
      "ellipsis",
      8,
      9,
      10,
      11,
      12,
    ]);
  });

  it("computes page size from height with a 5-15 range and 8 default", () => {
    expect(pageSizeForHeight(0)).toBe(DEFAULT_PAGE_SIZE);
    expect(pageSizeForHeight(38 * 10)).toBe(10);
    expect(pageSizeForHeight(38 * 2)).toBe(MIN_PAGE_SIZE);
    expect(pageSizeForHeight(38 * 40)).toBe(MAX_PAGE_SIZE);
  });

  it("resets to page one only when the search text changes", () => {
    expect(pageAfterSearch(3, "cement", "cement")).toBe(3);
    expect(pageAfterSearch(3, "cement", "bag")).toBe(1);
  });
});

describe("sale product filtering", () => {
  const cement = item();
  const tiles = item({
    id: "item-tiles",
    name: "Tiles 60x60",
    sku: "TIL-60",
    baseUnit: "m2",
    balance: 0,
    sellingUnits: [{ unitName: "box", factorToBase: 1.44 }],
  });

  it("matches name, code and selling unit without case drift", () => {
    expect(filterProducts([cement, tiles], "cement", false)).toEqual([cement]);
    expect(filterProducts([cement, tiles], "TIL-60", false)).toEqual([tiles]);
    expect(filterProducts([cement, tiles], "BAG", false)).toEqual([cement]);
  });

  it("hides zero balances when In stock only is on", () => {
    expect(filterProducts([cement, tiles], "", true)).toEqual([cement]);
    expect(filterProducts([cement, tiles], "", false)).toEqual([
      cement,
      tiles,
    ]);
  });
});

describe("add to cart", () => {
  it("uses the largest selling unit, else the base unit", () => {
    expect(
      defaultUnitForItem(
        item({
          sellingUnits: [
            { unitName: "bag", factorToBase: 50 },
            { unitName: "pallet", factorToBase: 1000 },
          ],
        }),
      ),
    ).toBe("pallet");
    expect(defaultUnitForItem(item({ sellingUnits: [] }))).toBe("kg");
  });

  it("adds a line with an empty quantity and the matching last price", () => {
    const lines = addItemToCart([], item(), [price()]);

    expect(lines).toEqual([
      {
        itemId: "item-cement",
        itemQuery: "Cement 50kg",
        unit: "bag",
        quantity: "",
        unitPrice: "700",
      },
    ]);
  });

  it("increments an empty line to one", () => {
    const existing: SaleLineValues[] = [
      {
        itemId: "item-cement",
        itemQuery: "Cement 50kg",
        unit: "bag",
        quantity: "",
        unitPrice: "700",
      },
    ];

    const lines = addItemToCart(existing, item(), [price()]);

    expect(lines).toHaveLength(1);
    expect(lines[0]?.quantity).toBe("1");
  });

  it("increments the quantity when the product is already in the cart", () => {
    const existing: SaleLineValues[] = [
      {
        itemId: "item-cement",
        itemQuery: "Cement 50kg",
        unit: "bag",
        quantity: "1.5",
        unitPrice: "700",
      },
    ];

    const lines = addItemToCart(existing, item(), [price()]);

    expect(lines).toHaveLength(1);
    expect(lines[0]?.quantity).toBe("2.5");
  });

  it("does not add an out-of-stock product", () => {
    const lines = addItemToCart([], item({ balance: 0 }), []);
    expect(lines).toEqual([]);
  });

  it("adds a low-balance product so another unit or unit can be chosen", () => {
    const lines = addItemToCart([], item({ balance: 30 }), []);
    expect(lines).toHaveLength(1);
    expect(lines[0]?.quantity).toBe("");
    expect(lines[0]?.unit).toBe("bag");
  });

  it("sums every line for one product in base units", () => {
    const lines: SaleLineValues[] = [
      {
        itemId: "item-cement",
        itemQuery: "Cement 50kg",
        unit: "bag",
        quantity: "2",
        unitPrice: "700",
      },
      {
        itemId: "item-cement",
        itemQuery: "Cement 50kg",
        unit: "kg",
        quantity: "30",
        unitPrice: "15",
      },
    ];

    expect(requestedBaseMilliForItem(lines, item())).toBe(130_000n);
  });

  it("stops In cart + before the next full unit would exceed stock", () => {
    const line = (quantity: string): SaleLineValues[] => [
      {
        itemId: "item-cement",
        itemQuery: "Cement 50kg",
        unit: "bag",
        quantity,
        unitPrice: "700",
      },
    ];

    expect(atMaxQuantity(line("36"), item())).toBe(false);
    expect(atMaxQuantity(line("37"), item())).toBe(true);
    expect(atMaxQuantity([], item())).toBe(false);
    expect(atMaxQuantity([], item({ balance: 30 }))).toBe(true);
    expect(atMaxQuantity([], item({ balance: 0 }))).toBe(true);

    const blankLine = line("");
    expect(atMaxQuantity(blankLine, item())).toBe(false);
    expect(atMaxQuantity(blankLine, item({ balance: 30 }))).toBe(true);
  });

  it("shows the receive link only to Owner and Warehouse", () => {
    expect(canReceiveStock("Owner")).toBe(true);
    expect(canReceiveStock("Warehouse")).toBe(true);
    expect(canReceiveStock("Sales")).toBe(false);
    expect(canReceiveStock("Accountant")).toBe(false);
    expect(canReceiveStock(null)).toBe(false);
  });

  it("does not paste a last price from a different unit", () => {
    const lines = addItemToCart([], item(), [price({ unitName: "kg" })]);
    expect(lines[0]?.unit).toBe("bag");
    expect(lines[0]?.unitPrice).toBe("");
  });

  it("formats quantity input without grouping separators", () => {
    expect(quantityInputValue(1000n)).toBe("1");
    expect(quantityInputValue(1500n)).toBe("1.5");
    expect(quantityInputValue(1_000_000n)).toBe("1000");
  });
});

describe("cart quantity rules", () => {
  it("rejects empty, zero and malformed quantities", () => {
    expect(quantityIsValid("")).toBe(false);
    expect(quantityIsValid("0")).toBe(false);
    expect(quantityIsValid("not a number")).toBe(false);
    expect(quantityIsValid("0.001")).toBe(true);
    expect(quantityIsValid("2")).toBe(true);
  });

  it("counts invalid lines and writes the N-lines message", () => {
    expect(
      invalidQuantityLineCount([
        { quantity: "" },
        { quantity: "1" },
        { quantity: "0" },
      ]),
    ).toBe(2);
    expect(quantityNeededMessage(2)).toBe(
      "Enter a quantity on 2 lines to save.",
    );
    expect(quantityNeededMessage(1)).toBe(
      "Enter a quantity on 1 line to save.",
    );
  });

  it("disables saving for invalid quantities and other blocked states", () => {
    const ready = {
      isSubmitting: false,
      saved: false,
      itemCount: 1,
      lastPriceLoading: false,
      invalidQuantityLines: 0,
      stockLimitLines: 0,
      serverShortageCount: 0,
    };

    expect(saleSaveDisabled(ready)).toBe(false);
    expect(
      saleSaveDisabled({ ...ready, invalidQuantityLines: 2 }),
    ).toBe(true);
    expect(saleSaveDisabled({ ...ready, lastPriceLoading: true })).toBe(true);
    expect(saleSaveDisabled({ ...ready, isSubmitting: true })).toBe(true);
    expect(saleSaveDisabled({ ...ready, saved: true })).toBe(true);
    expect(saleSaveDisabled({ ...ready, itemCount: 0 })).toBe(true);
    expect(saleSaveDisabled({ ...ready, stockLimitLines: 1 })).toBe(true);
    expect(saleSaveDisabled({ ...ready, serverShortageCount: 1 })).toBe(true);
  });

  it("moves Enter from quantity to price and on to the next quantity", () => {
    expect(cartEnterTarget("quantity", 0, 2)).toEqual({
      index: 0,
      field: "price",
    });
    expect(cartEnterTarget("price", 0, 2)).toEqual({
      index: 1,
      field: "quantity",
    });
    expect(cartEnterTarget("price", 1, 2)).toBeNull();
    expect(cartEnterTarget("quantity", 4, 2)).toBeNull();
  });

  it("blocks the add button at max and when out of stock", () => {
    const atMaxLine = [
      {
        itemId: "item-cement",
        itemQuery: "Cement 50kg",
        unit: "bag",
        quantity: "37",
        unitPrice: "700",
      },
    ];

    expect(atMaxQuantity(atMaxLine, item())).toBe(true);
    expect(addItemToCart(atMaxLine, item(), [])).toEqual(atMaxLine);
  });
});
