import type { CustomerLedger, CustomerSummary } from "@/lib/api/types";
import { authedFetch } from "./backend";

export function getCustomers(token: string): Promise<CustomerSummary[]> {
  return authedFetch<CustomerSummary[]>("/api/customers", token);
}

export function getCustomerLedger(
  token: string,
  id: string,
): Promise<CustomerLedger> {
  return authedFetch<CustomerLedger>(
    `/api/customers/${encodeURIComponent(id)}/ledger`,
    token,
  );
}
