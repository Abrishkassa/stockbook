import type { PaymentListItem } from "@/lib/api/types";
import { buildHistoryPath, type HistoryFilters } from "@/lib/history";
import { authedFetch } from "./backend";

export function getPayments(
  token: string,
  filters: HistoryFilters,
): Promise<PaymentListItem[]> {
  return authedFetch<PaymentListItem[]>(
    buildHistoryPath("/api/payments", filters),
    token,
  );
}
