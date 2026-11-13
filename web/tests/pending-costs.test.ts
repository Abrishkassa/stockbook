import { describe, expect, it } from "vitest";
import type { PendingCostRow } from "../lib/api/types";
import {
  pendingCostInputs,
  pendingCostIsValid,
  savePendingCosts,
} from "../lib/pending-costs";
import { strings } from "../lib/strings";

function row(id: string): PendingCostRow {
  return {
    id,
    itemId: `item-${id}`,
    itemName: `Item ${id}`,
    quantity: 2,
    quantityBase: 100,
    unit: "bag",
    baseUnit: "kg",
    supplierName: "Supplier",
    documentRef: "DN-1",
    occurredAt: "2026-10-20T08:00:00.000Z",
    unitCost: null,
  };
}

describe("pending cost inputs", () => {
  it("starts empty and accepts only a non-negative money value", () => {
    expect(pendingCostInputs([row("a"), row("b")])).toEqual({
      a: "",
      b: "",
    });
    expect(pendingCostIsValid("12.50")).toBe(true);
    expect(pendingCostIsValid(" 1 ")).toBe(true);
    expect(pendingCostIsValid("1.234")).toBe(false);
    expect(pendingCostIsValid("-1")).toBe(false);
    expect(pendingCostIsValid("")).toBe(false);
  });
});

describe("partial pending-cost saves", () => {
  it("saves valid rows even when an earlier row fails and skips empty rows", async () => {
    const rows = [row("a"), row("b"), row("c"), row("d")];
    const values = { a: "10.50", b: "", c: "bad", d: "20" };
    const calls: { id: string; cost: number; unit: string }[] = [];

    const result = await savePendingCosts(rows, values, async (entry, cost, unit) => {
      calls.push({ id: entry.id, cost, unit });
      if (entry.id === "a") throw new Error("The server rejected this cost.");
    });

    expect(calls).toEqual([
      { id: "a", cost: 10.5, unit: "bag" },
      { id: "d", cost: 20, unit: "bag" },
    ]);
    expect(result.saved.map((entry) => entry.id)).toEqual(["d"]);
    expect(result.failed.map((entry) => entry.row.id)).toEqual(["a", "c"]);
    expect(result.failed[0].message).toBe("The server rejected this cost.");
    expect(result.failed[1].message).toBe(strings.pendingCosts.invalidCost);
    expect(values).toEqual({ a: "10.50", b: "", c: "bad", d: "20" });
  });

  it("reports a row with no usable unit without calling the server", async () => {
    const noUnit = { ...row("a"), unit: null, baseUnit: null };
    let calls = 0;

    const result = await savePendingCosts(
      [noUnit],
      { a: "10" },
      async () => {
        calls += 1;
      },
    );

    expect(calls).toBe(0);
    expect(result.failed).toHaveLength(1);
    expect(result.failed[0].message).toBe(strings.pendingCosts.saveError);
  });
});
