import type { ItemListItem, LastPrice, Role } from "@/lib/api/types";
import { formatEtbAmount } from "./money";
import { ROLES } from "./roles";
import {
  factorForUnit,
  lastPriceForItem,
  priceInputValue,
  unitForLastPrice,
  type SaleLineValues,
} from "./sale";
import {
  baseQuantityMilli,
  parseBalance,
  parseQuantity,
} from "./sale-math";
import { TABLE_ROW_HEIGHT } from "./pagination";
import { strings } from "./strings";

export {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  MIN_PAGE_SIZE,
  MOBILE_PAGE_SIZE,
  clampPage,
  pageAfterSearch,
  pageCount,
  pageItems,
  pageRangeText,
  pageSizeForHeight,
} from "./pagination";
export type { PaginationItem } from "./pagination";

/** Product rows are 38px high on the dense desktop table. */
export const PRODUCT_ROW_HEIGHT = TABLE_ROW_HEIGHT;

/** The largest selling unit wins; an item without selling units sells in its base unit. */
export function defaultUnitForItem(item: ItemListItem): string {
  let best: { unitName: string; factorToBase: number } | null = null;

  for (const unit of item.sellingUnits) {
    if (!best || unit.factorToBase > best.factorToBase) {
      best = unit;
    }
  }

  return best?.unitName ?? item.baseUnit;
}

export function productMatchesQuery(
  item: ItemListItem,
  query: string,
): boolean {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return true;

  const haystack = [
    item.name,
    item.sku ?? "",
    item.baseUnit,
    ...item.sellingUnits.map((unit) => unit.unitName),
  ]
    .join(" ")
    .toLocaleLowerCase();

  return haystack.includes(needle);
}

export function filterProducts(
  items: readonly ItemListItem[],
  query: string,
  inStockOnly: boolean,
): ItemListItem[] {
  return items.filter(
    (item) =>
      (!inStockOnly || item.balance > 0) && productMatchesQuery(item, query),
  );
}

export function quantityInputValue(milli: bigint): string {
  const whole = milli / 1000n;
  const fraction = (milli % 1000n)
    .toString()
    .padStart(3, "0")
    .replace(/0+$/, "");

  return fraction ? `${whole}.${fraction}` : whole.toString();
}

export function incrementQuantity(value: string): string {
  const parsed = parseQuantity(value);
  return quantityInputValue((parsed ?? 0n) + 1000n);
}

/** Empty, zero and unreadable quantities cannot be saved. */
export function quantityIsValid(value: string): boolean {
  const parsed = parseQuantity(value);
  return parsed !== null && parsed > 0n;
}

/** Total requested base quantity for one product across all of its cart lines. */
export function requestedBaseMilliForItem(
  lines: readonly SaleLineValues[],
  item: ItemListItem,
): bigint | null {
  let total = 0n;

  for (const line of lines) {
    if (line.itemId !== item.id) continue;
    // A freshly added line starts empty; it counts as zero so "In cart +"
    // can still tell whether the next full unit fits.
    if (line.quantity.trim() === "") continue;
    const factor = factorForUnit(item, line.unit);
    if (factor === null) return null;
    const base = baseQuantityMilli(line.quantity, factor);
    if (base === null) return null;
    total += base;
  }

  return total;
}

/**
 * True when one more press of "In cart +" would exceed the product balance.
 * The press adds one of the line's current unit, so a 30 kg balance with a
 * 50 kg bag is already at the maximum.
 */
export function atMaxQuantity(
  lines: readonly SaleLineValues[],
  item: ItemListItem,
): boolean {
  const balance = parseBalance(item.balance);
  if (balance === null || balance <= 0n) return true;

  const requested = requestedBaseMilliForItem(lines, item);
  if (requested === null) return false;

  const existing = lines.find((line) => line.itemId === item.id);
  const unit = existing?.unit || defaultUnitForItem(item);
  const factor = factorForUnit(item, unit);
  if (factor === null) return false;

  const step = baseQuantityMilli("1", factor);
  return step === null || requested + step > balance;
}

/** Owner and Warehouse may top up stock; Sales must never see the link. */
export function canReceiveStock(role: Role | null | undefined): boolean {
  return role === ROLES.owner || role === ROLES.warehouse;
}

export function invalidQuantityLineCount(
  lines: readonly Pick<SaleLineValues, "quantity">[],
): number {
  return lines.filter((line) => !quantityIsValid(line.quantity)).length;
}

export function quantityNeededMessage(count: number): string {
  return strings.sale.quantityNeeded(count);
}

export type SaleSaveState = {
  isSubmitting: boolean;
  saved: boolean;
  itemCount: number;
  lastPriceLoading: boolean;
  invalidQuantityLines: number;
  stockLimitLines: number;
  serverShortageCount: number;
};

export function saleSaveDisabled({
  isSubmitting,
  saved,
  itemCount,
  lastPriceLoading,
  invalidQuantityLines,
  stockLimitLines,
  serverShortageCount,
}: SaleSaveState): boolean {
  return (
    isSubmitting ||
    saved ||
    itemCount === 0 ||
    lastPriceLoading ||
    invalidQuantityLines > 0 ||
    stockLimitLines > 0 ||
    serverShortageCount > 0
  );
}

export type CartFocusField = "quantity" | "price";

export type CartFocusTarget = {
  index: number;
  field: CartFocusField;
};

/** Enter moves quantity to price on the same line, then price to the next quantity. */
export function cartEnterTarget(
  field: CartFocusField,
  index: number,
  lineCount: number,
): CartFocusTarget | null {
  if (index < 0 || index >= lineCount) return null;
  if (field === "quantity") return { index, field: "price" };
  return index + 1 < lineCount
    ? { index: index + 1, field: "quantity" }
    : null;
}

/**
 * Add a product to the cart. One line per product: a second press increments the
 * quantity. New lines start empty so the quantity is always a deliberate entry.
 * The price is prefilled only when the last-price unit matches the default unit,
 * so a per-kg price is never pasted into a per-bag line.
 */
export function addItemToCart(
  lines: readonly SaleLineValues[],
  item: ItemListItem,
  lastPrices: readonly LastPrice[],
): SaleLineValues[] {
  const existingIndex = lines.findIndex((line) => line.itemId === item.id);

  if (item.balance <= 0) return [...lines];
  if (existingIndex >= 0 && atMaxQuantity(lines, item)) return [...lines];

  if (existingIndex >= 0) {
    return lines.map((line, index) =>
      index === existingIndex
        ? { ...line, quantity: incrementQuantity(line.quantity) }
        : line,
    );
  }

  const unit = defaultUnitForItem(item);
  const price = lastPriceForItem(lastPrices, item.id);
  const priceUnit = price ? unitForLastPrice(item, price) : null;
  const unitPrice =
    price &&
    priceUnit &&
    priceUnit.toLocaleLowerCase() === unit.toLocaleLowerCase()
      ? priceInputValue(price)
      : "";

  return [
    ...lines,
    {
      itemId: item.id,
      itemQuery: item.name,
      unit,
      quantity: "",
      unitPrice,
    },
  ];
}

export function lastPriceLabel(
  item: ItemListItem,
  price: LastPrice | null,
): string | null {
  if (!price) return null;
  const unit = unitForLastPrice(item, price);
  if (!unit) return null;
  return strings.sale.picker.pricePerUnit(formatEtbAmount(price.unitPrice), unit);
}
