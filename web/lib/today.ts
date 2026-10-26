import type { DailySummary, InvoiceListItem } from "@/lib/api/types";

export type DayStrip = {
  date: string;
  sales: number | null;
  collected: number | null;
};

/**
 * Turns the seven settled daily-summary promises into strip data. A rejected day keeps
 * its date but has no numbers, so one failed historical day cannot hide the whole page.
 */
export function buildDayStrip(
  dates: readonly string[],
  results: readonly PromiseSettledResult<DailySummary>[],
): DayStrip[] {
  return dates.map((date, index) => {
    const result = results[index];

    if (!result || result.status === "rejected") {
      return { date, sales: null, collected: null };
    }

    return {
      date,
      sales: result.value.totalSales,
      collected: result.value.collections,
    };
  });
}

export function todayFromResults(
  dates: readonly string[],
  results: readonly PromiseSettledResult<DailySummary>[],
): DailySummary | null {
  const result = results[dates.length - 1];

  return result?.status === "fulfilled" ? result.value : null;
}

/** The newest invoice is not always a sale: a voided invoice is still in the list. */
export function lastSaleFromInvoices(
  invoices: readonly InvoiceListItem[],
): InvoiceListItem | null {
  return invoices.find((invoice) => !invoice.voided) ?? null;
}

/** Recent activity keeps voided invoices; only Last sale skips them. */
export function recentInvoices(
  invoices: readonly InvoiceListItem[],
  count = 5,
): InvoiceListItem[] {
  return invoices.slice(0, count);
}
