import type { StockMovements } from "@/lib/api/types";
import { authedFetch } from "./backend";
import type { MovementFilters } from "@/lib/stock-movements";

export function getStockMovements(
  token: string,
  filters: MovementFilters,
): Promise<StockMovements> {
  const query = new URLSearchParams();
  if (filters.itemId) query.set("itemId", filters.itemId);
  if (filters.type) query.set("type", filters.type);
  if (filters.from) query.set("from", filters.from);
  if (filters.to) query.set("to", filters.to);
  query.set("limit", "200");
  return authedFetch<StockMovements>(
    `/api/stock/movements?${query.toString()}`,
    token,
  );
}
