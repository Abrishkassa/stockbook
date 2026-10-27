import type { ItemListItem } from "@/lib/api/types";
import { authedFetch } from "./backend";

export function getItems(token: string): Promise<ItemListItem[]> {
  return authedFetch<ItemListItem[]>("/api/items", token);
}
