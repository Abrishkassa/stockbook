import type { ItemListItem, LastPrice } from "@/lib/api/types";
import { formatEtbAmount } from "./money";
import {
  lastPriceForItem,
  priceInputValue,
  unitForLastPrice,
  type SaleLineValues,
} from "./sale";
import { parseQuantity } from "./sale-math";
import { strings } from "./strings";

/** Product rows are 38px high on the dense desktop table. */
export const PRODUCT_ROW_HEIGHT = 38;
export const DEFAULT_PAGE_SIZE = 8;
export const MIN_PAGE_SIZE = 5;
export const MAX_PAGE_SIZE = 15;
export const MOBILE_PAGE_SIZE = 6;

export type PaginationItem = number | "ellipsis";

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

export function pageCount(total: number, pageSize: number): number {
  if (total <= 0) return 1;
  return Math.max(1, Math.ceil(total / Math.max(1, pageSize)));
}

export function clampPage(page: number, totalPages: number): number {
  const last = Math.max(1, totalPages);
  if (!Number.isFinite(page)) return 1;
  return Math.min(Math.max(1, Math.trunc(page)), last);
}

/** "Showing 1-10 of 31". An empty result reads "Showing 0-0 of 0". */
export function pageRangeText(
  page: number,
  pageSize: number,
  total: number,
): string {
  if (total <= 0) return strings.sale.picker.showingRange(0, 0, 0);

  const current = clampPage(page, pageCount(total, pageSize));
  const first = (current - 1) * pageSize + 1;
  const last = Math.min(current * pageSize, total);

  return strings.sale.picker.showingRange(first, last, total);
}

/**
 * Page buttons for more than seven pages:
 * 1 … 4 5 6 … 12. Seven or fewer pages are listed in full.
 */
export function pageItems(
  page: number,
  totalPages: number,
): PaginationItem[] {
  const last = Math.max(1, totalPages);
  const current = clampPage(page, last);

  if (last <= 7) {
    return Array.from({ length: last }, (_, index) => index + 1);
  }

  if (current <= 4) {
    return [1, 2, 3, 4, 5, "ellipsis", last];
  }

  if (current >= last - 3) {
    return [
      1,
      "ellipsis",
      last - 4,
      last - 3,
      last - 2,
      last - 1,
      last,
    ];
  }

  return [1, "ellipsis", current - 1, current, current + 1, "ellipsis", last];
}

export function pageSizeForHeight(
  bodyHeight: number,
  rowHeight: number = PRODUCT_ROW_HEIGHT,
): number {
  if (!Number.isFinite(bodyHeight) || bodyHeight <= 0) {
    return DEFAULT_PAGE_SIZE;
  }

  const rows = Math.floor(bodyHeight / Math.max(1, rowHeight));
  return Math.min(MAX_PAGE_SIZE, Math.max(MIN_PAGE_SIZE, rows));
}

export function pageAfterSearch(
  currentPage: number,
  previousQuery: string,
  nextQuery: string,
): number {
  return previousQuery === nextQuery ? currentPage : 1;
}

/** Quantity inputs show plain decimals, never grouped thousands. */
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
};

export function saleSaveDisabled({
  isSubmitting,
  saved,
  itemCount,
  lastPriceLoading,
  invalidQuantityLines,
}: SaleSaveState): boolean {
  return (
    isSubmitting ||
    saved ||
    itemCount === 0 ||
    lastPriceLoading ||
    invalidQuantityLines > 0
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

export function stockBelowZero(
  stockLeftMilli: bigint | null | undefined,
): boolean {
  return (
    stockLeftMilli !== null &&
    stockLeftMilli !== undefined &&
    stockLeftMilli < 0n
  );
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
