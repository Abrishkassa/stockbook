import type { StockMovementType } from "@/lib/api/types";
import { isAddisDay, type RawSearchParams } from "@/lib/history";
import { strings } from "@/lib/strings";

export type MovementFilters = {
  itemId: string;
  type: string;
  from: string;
  to: string;
};

export const STOCK_MOVEMENT_TYPES: readonly StockMovementType[] = [
  "Received",
  "Sold",
  "Adjusted",
  "VoidReversal",
];

export function isStockMovementType(
  value: string,
): value is StockMovementType {
  return STOCK_MOVEMENT_TYPES.includes(value as StockMovementType);
}

export function readMovementFilters(
  params: RawSearchParams,
): MovementFilters {
  const first = (value: string | string[] | undefined) =>
    typeof value === "string" ? value : "";
  const type = first(params.type);

  return {
    itemId: first(params.itemId),
    type: isStockMovementType(type) ? type : "",
    from: first(params.from),
    to: first(params.to),
  };
}

export function movementRangeError(filters: MovementFilters): string | null {
  if (filters.from && !isAddisDay(filters.from)) {
    return strings.stock.movements.fromAfterTo;
  }
  if (filters.to && !isAddisDay(filters.to)) {
    return strings.stock.movements.fromAfterTo;
  }
  if (filters.from && filters.to && filters.from > filters.to) {
    return strings.stock.movements.fromAfterTo;
  }
  return null;
}

export function buildMovementPath(filters: MovementFilters): string {
  const query = new URLSearchParams();
  if (filters.itemId) query.set("itemId", filters.itemId);
  if (filters.type) query.set("type", filters.type);
  if (filters.from) query.set("from", filters.from);
  if (filters.to) query.set("to", filters.to);
  const text = query.toString();
  return text ? `/stock/movements?${text}` : "/stock/movements";
}

export function movementTypeLabel(type: StockMovementType): string {
  return strings.stock.movements.types[type];
}

export function movementQuantityLabel(
  quantity: number,
  unit: string | null,
): string {
  const number =
    quantity > 0
      ? `+${new Intl.NumberFormat("en-US", {
          maximumFractionDigits: 3,
        }).format(quantity)}`
      : new Intl.NumberFormat("en-US", {
          maximumFractionDigits: 3,
        }).format(quantity);
  return unit ? `${number} ${unit}` : number;
}
