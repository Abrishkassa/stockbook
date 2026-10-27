import type { InvoiceDetail, InvoiceListItem } from "@/lib/api/types";
import { buildHistoryPath, type HistoryFilters } from "@/lib/history";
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

export function getInvoiceHistory(
  token: string,
  filters: HistoryFilters,
): Promise<InvoiceListItem[]> {
  return authedFetch<InvoiceListItem[]>(
    buildHistoryPath("/api/invoices", filters),
    token,
  );
}

export function getInvoice(token: string, id: string): Promise<InvoiceDetail> {
  return authedFetch<InvoiceDetail>(
    `/api/invoices/${encodeURIComponent(id)}`,
    token,
  );
}
