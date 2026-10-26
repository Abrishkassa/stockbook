import type {
  CreateCustomerInput,
  CustomerDetail,
  CustomerLedger,
  CustomerSummary,
} from "@/lib/api/types";
import { authedFetch } from "./backend";

export function getCustomers(token: string): Promise<CustomerSummary[]> {
  return authedFetch<CustomerSummary[]>("/api/customers", token);
}

export function getCustomerLedger(
  token: string,
  customerId: string,
): Promise<CustomerLedger> {
  return authedFetch<CustomerLedger>(
    `/api/customers/${encodeURIComponent(customerId)}/ledger`,
    token,
  );
}

export function createCustomer(
  token: string,
  input: CreateCustomerInput,
): Promise<CustomerDetail> {
  return authedFetch<CustomerDetail>("/api/customers", token, {
    method: "POST",
    body: JSON.stringify(input),
  });
}
