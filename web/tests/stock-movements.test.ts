import { describe, expect, it } from "vitest";
import {
  STOCK_MOVEMENT_TYPES,
  buildMovementPath,
  isStockMovementType,
  movementQuantityLabel,
  movementRangeError,
  movementTypeLabel,
  readMovementFilters,
} from "../lib/stock-movements";
import { strings } from "../lib/strings";

describe("stock movement filters", () => {
  it("keeps only known movement types", () => {
    expect(readMovementFilters({ type: "Sold" }).type).toBe("Sold");
    expect(readMovementFilters({ type: "sold" }).type).toBe("");
    expect(readMovementFilters({ type: "VoidReversal" }).type).toBe(
      "VoidReversal",
    );
    expect(isStockMovementType("Adjusted")).toBe(true);
    expect(isStockMovementType("Received ")).toBe(false);
  });

  it("ignores array query values and defaults the rest", () => {
    expect(
      readMovementFilters({
        itemId: ["item-1", "item-2"],
        type: ["Sold"],
        from: "2026-10-01",
        to: "2026-10-27",
      }),
    ).toEqual({
      itemId: "",
      type: "",
      from: "2026-10-01",
      to: "2026-10-27",
    });
    expect(readMovementFilters({})).toEqual({
      itemId: "",
      type: "",
      from: "",
      to: "",
    });
  });

  it("rejects impossible days and start dates after end dates", () => {
    expect(
      movementRangeError({
        itemId: "",
        type: "",
        from: "2026-02-30",
        to: "",
      }),
    ).toBe(strings.stock.movements.fromAfterTo);
    expect(
      movementRangeError({
        itemId: "",
        type: "",
        from: "2026-10-27",
        to: "2026-10-26",
      }),
    ).toBe(strings.stock.movements.fromAfterTo);
    expect(
      movementRangeError({
        itemId: "",
        type: "",
        from: "2026-10-26",
        to: "2026-10-27",
      }),
    ).toBeNull();
  });

  it("builds a shareable register path", () => {
    expect(
      buildMovementPath({
        itemId: "item 1",
        type: "Sold",
        from: "2026-10-01",
        to: "",
      }),
    ).toBe("/stock/movements?itemId=item+1&type=Sold&from=2026-10-01");
    expect(
      buildMovementPath({ itemId: "", type: "", from: "", to: "" }),
    ).toBe("/stock/movements");
  });
});

describe("stock movement labels", () => {
  it("covers every backend movement type", () => {
    expect(STOCK_MOVEMENT_TYPES).toEqual([
      "Received",
      "Sold",
      "Adjusted",
      "VoidReversal",
    ]);
    for (const type of STOCK_MOVEMENT_TYPES) {
      expect(movementTypeLabel(type)).toBeTruthy();
    }
  });

  it("signs changes and keeps the unit readable", () => {
    expect(movementQuantityLabel(2.5, "kg")).toBe("+2.5 kg");
    expect(movementQuantityLabel(-2.5, "kg")).toBe("-2.5 kg");
    expect(movementQuantityLabel(0, null)).toBe("0");
    expect(movementQuantityLabel(1234.5, "m2")).toBe("+1,234.5 m2");
  });
});
