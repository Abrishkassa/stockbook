import type { PriceListRow } from "@/lib/api/types";
import { authedFetch } from "./backend";

export function getPrices(token: string): Promise<PriceListRow[]> {
  return authedFetch<PriceListRow[]>("/api/prices", token);
}
