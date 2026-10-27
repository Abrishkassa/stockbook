import type { InvoiceDetail, InvoiceListItem } from "@/lib/api/types";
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

export function getInvoice(token: string, id: string): Promise<InvoiceDetail> {
  return authedFetch<InvoiceDetail>(
    `/api/invoices/${encodeURIComponent(id)}`,
    token,
  );
}
