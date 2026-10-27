import type {
  BinCardEntry,
  ItemListItem,
  LastPrice,
} from "@/lib/api/types";
import { authedFetch } from "./backend";

export function getItems(token: string): Promise<ItemListItem[]> {
  return authedFetch<ItemListItem[]>("/api/items", token);
}

export function getItem(token: string, id: string): Promise<ItemListItem> {
  return authedFetch<ItemListItem>(`/api/items/${id}`, token);
}

export function getBinCard(
  token: string,
  itemId: string,
): Promise<BinCardEntry[]> {
  return authedFetch<BinCardEntry[]>(
    `/api/stock/bincard/${itemId}`,
    token,
  );
}

export function getLastPrices(
  token: string,
  customerId?: string,
): Promise<LastPrice[]> {
  const query = customerId
    ? `?customerId=${encodeURIComponent(customerId)}`
    : "";
  return authedFetch<LastPrice[]>(
    `/api/items/last-prices${query}`,
    token,
  );
}
