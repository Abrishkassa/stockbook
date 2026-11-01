import type {
  InvoiceListItem,
  PaymentListItem,
  PaymentMethod,
} from "@/lib/api/types";
import { getStrings } from "@/lib/i18n";
import type { Locale, Strings } from "@/lib/i18n/types";

export type HistoryFilters = {
  from: string;
  to: string;
  customerId: string;
  q: string;
};

export type RawSearchParams = Record<
  string,
  string | string[] | undefined
>;

const ADDIS_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

function first(value: string | string[] | undefined): string {
  return typeof value === "string" ? value : "";
}

/**
 * Date inputs already carry Addis calendar days. They are sent unchanged so the backend
 * can apply its Africa/Addis_Ababa day boundaries; converting them to UTC would shift
 * evening sales into the wrong day.
 */
export function isAddisDay(value: string): boolean {
  const match = ADDIS_DAY.exec(value);
  if (!match) return false;

  const [, year, month, day] = match.map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function readHistoryFilters(params: RawSearchParams): HistoryFilters {
  const from = first(params.from);
  const to = first(params.to);
  const customerId = first(params.customerId);

  return {
    from: isAddisDay(from) ? from : "",
    to: isAddisDay(to) ? to : "",
    customerId,
    q: first(params.q).trim(),
  };
}

export function historyRangeError(filters: HistoryFilters): string | null {
  if (filters.from && filters.to && filters.from > filters.to) {
    return "from_after_to";
  }
  return null;
}

export function buildHistoryPath(
  basePath: string,
  filters: HistoryFilters,
  limit = 200,
): string {
  const params = new URLSearchParams({ limit: String(limit) });
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  if (filters.customerId) params.set("customerId", filters.customerId);
  return `${basePath}?${params.toString()}`;
}

export function filterInvoicesByText(
  invoices: readonly InvoiceListItem[],
  query: string,
  locale: Locale = "en",
): InvoiceListItem[] {
  const needle = query.trim().toLocaleLowerCase(locale);
  if (!needle) return [...invoices];

  return invoices.filter((invoice) =>
    [invoice.number, invoice.customerName ?? "", invoice.type]
      .join(" ")
      .toLocaleLowerCase(locale)
      .includes(needle),
  );
}

export function filterPaymentsByText(
  payments: readonly PaymentListItem[],
  query: string,
  locale: Locale = "en",
  strings: Strings = getStrings(locale),
): PaymentListItem[] {
  const needle = query.trim().toLocaleLowerCase(locale);
  if (!needle) return [...payments];

  return payments.filter((payment) =>
    [
      payment.customerName ?? "",
      payment.reference ?? "",
      paymentMethodLabel(payment.method, strings),
    ]
      .join(" ")
      .toLocaleLowerCase(locale)
      .includes(needle),
  );
}

export function paymentMethodLabel(
  method: PaymentMethod,
  strings: Strings = getStrings("en"),
): string {
  return strings.payments.methods[method];
}
