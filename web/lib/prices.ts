import type {
  BulkPriceResult,
  ItemListItem,
  ItemPrice,
  PriceListRow,
  Role,
} from "@/lib/api/types";
import { formatScaled, parseFactor, parseUnitPrice } from "./sale-math";
import { canReadCosts } from "./roles";

export type PriceRow = {
  key: string;
  itemId: string;
  name: string;
  baseUnit: string;
  unitName: string;
  factorToBase: number | null;
  price: number | null;
  updatedAt: string | null;
  averageCostPerUnit: string | null;
  lastCostPerUnit: string | null;
};

export type BulkPriceMode = "set" | "percent";

export type BulkPreviewRow = {
  key: string;
  itemId: string;
  name: string;
  unitName: string;
  oldPrice: number | null;
  newPrice: number;
};

export type PriceColumn =
  | "product"
  | "unit"
  | "price"
  | "averageCost"
  | "margin"
  | "lastCost"
  | "updated";

/** Hidden cost columns are a pure decision so they can be tested without a DOM. */
export function priceColumnsForRole(role: Role): PriceColumn[] {
  const base: PriceColumn[] = ["product", "unit", "price"];
  if (canReadCosts(role)) base.push("averageCost", "margin", "lastCost");
  base.push("updated");
  return base;
}

export function priceRowKey(itemId: string, unitName: string): string {
  return `${itemId}::${unitName}`;
}

export function splitPriceRowKey(key: string): { itemId: string; unitName: string } {
  const index = key.indexOf("::");
  return {
    itemId: key.slice(0, index),
    unitName: key.slice(index + 2),
  };
}

/** Cost per selling unit, rounded to 4 dp with integer math only. */
export function costPerUnit(
  costPerBase: number | null | undefined,
  factorToBase: number | null | undefined,
): string | null {
  if (costPerBase === null || costPerBase === undefined) return null;
  if (factorToBase === null || factorToBase === undefined) return null;
  const cost = parseUnitPrice(String(costPerBase));
  const factor = parseFactor(factorToBase);
  if (cost === null || factor === null) return null;
  return formatScaled((cost * factor + 500_000n) / 1_000_000n, 4);
}

function unitFactor(item: ItemListItem, unitName: string): number | null {
  if (unitName === item.baseUnit) return 1;
  return (
    item.sellingUnits.find((unit) => unit.unitName === unitName)?.factorToBase ??
    null
  );
}

function pricesForItem(
  item: ItemListItem,
  listed: PriceListRow | undefined,
): Map<string, ItemPrice> {
  const prices = new Map<string, ItemPrice>();
  for (const price of item.prices ?? []) prices.set(price.unitName, price);
  for (const price of listed?.prices ?? []) prices.set(price.unitName, price);
  return prices;
}

/**
 * One row per product unit. Base and selling units are included even before a price
 * exists, so "No price" is visible and the owner can set it from this screen.
 */
export function buildPriceRows(
  items: ItemListItem[],
  listed: PriceListRow[],
): PriceRow[] {
  const byId = new Map(listed.map((row) => [row.id, row]));
  const rows: PriceRow[] = [];

  for (const item of items) {
    const prices = pricesForItem(item, byId.get(item.id));
    const units = [
      item.baseUnit,
      ...item.sellingUnits.map((unit) => unit.unitName),
      ...Array.from(prices.keys()),
    ].filter((unit, index, all) => all.indexOf(unit) === index);

    for (const unit of units) {
      const price = prices.get(unit) ?? null;
      const factor = unitFactor(item, unit);
      rows.push({
        key: priceRowKey(item.id, unit),
        itemId: item.id,
        name: item.name,
        baseUnit: item.baseUnit,
        unitName: unit,
        factorToBase: factor,
        price: price?.price ?? null,
        updatedAt: price?.updatedAt ?? null,
        averageCostPerUnit: costPerUnit(item.averageCostPerBase, factor),
        lastCostPerUnit: costPerUnit(item.lastCostPerBase, factor),
      });
    }
  }

  return rows.sort(
    (left, right) =>
      left.name.localeCompare(right.name) ||
      left.unitName.localeCompare(right.unitName),
  );
}

function parsePercent(value: string): bigint | null {
  const trimmed = value.trim();
  if (!/^-?(?:\d+|\d*\.\d+)$/.test(trimmed)) return null;
  const negative = trimmed.startsWith("-");
  const unsigned = negative ? trimmed.slice(1) : trimmed;
  const [whole = "0", fraction = ""] = unsigned.split(".");
  if (fraction.length > 4) return null;
  const scaled =
    BigInt(whole || "0") * 10_000n +
    BigInt((fraction || "").padEnd(4, "0") || "0");
  return negative ? -scaled : scaled;
}

/** Round a price string to integer cents. Invalid values return null. */
function priceCents(value: number | string): bigint | null {
  const scaled = parseUnitPrice(String(value));
  return scaled === null ? null : (scaled + 50n) / 100n;
}

function centsToNumber(cents: bigint): number {
  return Number(cents) / 100;
}

/**
 * Preview a bulk change before the request. Percent changes cover every price for the
 * selected products, matching POST /api/prices/bulk. Set-price changes touch only the
 * selected product-unit rows.
 */
export function previewBulkPrices(
  rows: PriceRow[],
  selectedKeys: ReadonlySet<string>,
  mode: BulkPriceMode,
  input: string,
): BulkPreviewRow[] {
  if (selectedKeys.size === 0) return [];

  if (mode === "set") {
    const price = priceCents(input);
    if (price === null || price < 0n) return [];
    return rows
      .filter((row) => selectedKeys.has(row.key))
      .map((row) => ({
        key: row.key,
        itemId: row.itemId,
        name: row.name,
        unitName: row.unitName,
        oldPrice: row.price,
        newPrice: centsToNumber(price),
      }));
  }

  const percent = parsePercent(input);
  if (percent === null) return [];
  const selectedItemIds = new Set(
    rows.filter((row) => selectedKeys.has(row.key)).map((row) => row.itemId),
  );

  return rows.flatMap((row) => {
    if (!selectedItemIds.has(row.itemId) || row.price === null) return [];
    const oldCents = priceCents(row.price);
    if (oldCents === null) return [];
    const newCents =
      (oldCents * (1_000_000n + percent) + 500_000n) / 1_000_000n;
    if (newCents < 0n) return [];
    return [
      {
        key: row.key,
        itemId: row.itemId,
        name: row.name,
        unitName: row.unitName,
        oldPrice: row.price,
        newPrice: centsToNumber(newCents),
      },
    ];
  });
}

export function bulkRequestFor(
  preview: BulkPreviewRow[],
  mode: BulkPriceMode,
  input: string,
):
  | { itemIds: string[]; percent: number }
  | { prices: { itemId: string; unitName: string; price: number }[] } {
  if (mode === "percent") {
    return {
      itemIds: Array.from(new Set(preview.map((row) => row.itemId))),
      percent: Number(input.trim()),
    };
  }
  return {
    prices: preview.map((row) => ({
      itemId: row.itemId,
      unitName: row.unitName,
      price: row.newPrice,
    })),
  };
}

/** Apply the server's response so the table shows the real saved values. */
export function applyBulkResult(rows: PriceRow[], result: BulkPriceResult): PriceRow[] {
  const byKey = new Map(rows.map((row) => [row.key, row]));
  for (const change of result.prices) {
    const key = priceRowKey(change.itemId, change.unitName);
    const row = byKey.get(key);
    if (!row) continue;
    const next = change.newPrice ?? change.price;
    if (next !== undefined) row.price = next;
    row.updatedAt = new Date().toISOString();
  }
  return rows;
}

export function priceIsValid(value: string): boolean {
  const parsed = parseUnitPrice(value);
  return parsed !== null && parsed >= 0n;
}

export function percentIsValid(value: string): boolean {
  return parsePercent(value) !== null;
}
