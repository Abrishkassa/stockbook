import type { CustomerSummary } from "@/lib/api/types";
import { authedFetch } from "./backend";

export function getCustomers(token: string): Promise<CustomerSummary[]> {
  return authedFetch<CustomerSummary[]>("/api/customers", token);
}
