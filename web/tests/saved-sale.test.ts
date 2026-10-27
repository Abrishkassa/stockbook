import { describe, expect, it } from "vitest";
import {
  LAST_SALE_STORAGE_KEY,
  readLastSaleNotice,
  writeLastSaleNotice,
  type LastSaleNotice,
} from "../lib/saved-sale";

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  };
}

const notice: LastSaleNotice = {
  invoiceId: "invoice-1",
  warnings: [
    {
      code: "insufficient_stock",
      itemId: "item-1",
      name: "Cement 50kg",
      requested: 2000,
      available: 1850,
      resultingBalance: -150,
    },
  ],
  baseUnits: { "item-1": "kg" },
};

describe("saved sale notice", () => {
  it("hands the POST warnings to the matching invoice once", () => {
    const storage = memoryStorage();
    writeLastSaleNotice(storage, notice);

    expect(readLastSaleNotice(storage, "invoice-1")).toEqual(notice);
    expect(storage.getItem(LAST_SALE_STORAGE_KEY)).toBeNull();
    expect(readLastSaleNotice(storage, "invoice-1")).toBeNull();
  });

  it("keeps a notice for a different invoice", () => {
    const storage = memoryStorage();
    writeLastSaleNotice(storage, notice);

    expect(readLastSaleNotice(storage, "invoice-2")).toBeNull();
    expect(readLastSaleNotice(storage, "invoice-1")).toEqual(notice);
  });

  it("clears corrupt storage", () => {
    const storage = memoryStorage();
    storage.setItem(LAST_SALE_STORAGE_KEY, "{not-json");

    expect(readLastSaleNotice(storage, "invoice-1")).toBeNull();
    expect(storage.getItem(LAST_SALE_STORAGE_KEY)).toBeNull();
  });

  it("ignores a notice with the wrong shape", () => {
    const storage = memoryStorage();
    storage.setItem(
      LAST_SALE_STORAGE_KEY,
      JSON.stringify({ invoiceId: "invoice-1", warnings: [{}] }),
    );

    expect(readLastSaleNotice(storage, "invoice-1")).toBeNull();
  });
});
