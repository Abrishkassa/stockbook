import type { PendingCostRow } from "@/lib/api/types";
import { authedFetch } from "./backend";

export function getPendingCosts(token: string): Promise<PendingCostRow[]> {
  return authedFetch<PendingCostRow[]>(
    "/api/stock/pending-costs?limit=200",
    token,
  );
}
