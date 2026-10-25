import type { InvoiceListItem } from "@/lib/api/types";
import { authedFetch } from "./backend";

export function getInvoices(
  token: string,
  limit: number,
): Promise<InvoiceListItem[]> {
  return authedFetch<InvoiceListItem[]>(
    `/api/invoices?limit=${encodeURIComponent(String(limit))}`,
    token,
  );
}
