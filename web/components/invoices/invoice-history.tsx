import Link from "next/link";
import { StatusPill } from "@/components/status-pill";
import type { CustomerSummary, InvoiceListItem } from "@/lib/api/types";
import { addisToday, formatAddisDate } from "@/lib/dates";
import {
  filterInvoicesByText,
  type HistoryFilters,
} from "@/lib/history";
import { formatEtb } from "@/lib/money";
import { paymentMethodLabel } from "@/lib/payment-methods";
import { fmt } from "@/lib/i18n";
import { getRequestI18n } from "@/lib/i18n/server";
import type { Strings } from "@/lib/i18n/types";

type InvoiceHistoryProps = {
  invoices: InvoiceListItem[];
  customers: CustomerSummary[];
  filters: HistoryFilters;
  rangeError: string | null;
};

function InvoiceStatus({
  invoice,
  strings,
}: {
  invoice: InvoiceListItem;
  strings: Strings;
}) {
  if (!invoice.voided) return <span className="text-muted">—</span>;

  return (
    <div className="space-y-1">
      <StatusPill tone="neutral">{strings.invoices.voided}</StatusPill>
      {invoice.voidReason ? (
        <p className="max-w-xs whitespace-pre-wrap break-words text-small text-muted">
          {fmt(strings.invoices.voidedReason, { reason: invoice.voidReason })}
        </p>
      ) : null}
    </div>
  );
}

export async function InvoiceHistory({
  invoices,
  customers,
  filters,
  rangeError,
}: InvoiceHistoryProps) {
  const { strings, locale } = await getRequestI18n();
  const visible = filterInvoicesByText(invoices, filters.q, locale);

  return (
    <div className="space-y-5">
      <header>
        <p className="text-small font-semibold text-primary">
          {strings.invoices.eyebrow}
        </p>
        <h1 className="mt-1 text-page-title font-bold text-ink">
          {strings.invoices.title}
        </h1>
        <p className="mt-2 max-w-prose text-muted">
          {strings.invoices.subtitle}
        </p>
      </header>

      <form
        method="get"
        action="/invoices"
        className="rounded-card border border-line bg-card p-4 md:p-5"
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-body font-bold text-ink">
            {strings.invoices.filtersTitle}
          </h2>
          <Link
            href="/invoices"
            className="inline-flex min-h-touch items-center text-small font-semibold text-primary underline"
          >
            {strings.invoices.clear}
          </Link>
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div>
            <label
              htmlFor="invoice-from"
              className="block text-small font-semibold text-ink"
            >
              {strings.invoices.from}
            </label>
            <input
              id="invoice-from"
              name="from"
              type="date"
              defaultValue={filters.from}
              className="mt-1.5 h-12 w-full rounded-control border border-line bg-card px-3 text-body text-ink"
            />
          </div>
          <div>
            <label
              htmlFor="invoice-to"
              className="block text-small font-semibold text-ink"
            >
              {strings.invoices.to}
            </label>
            <input
              id="invoice-to"
              name="to"
              type="date"
              defaultValue={filters.to}
              className="mt-1.5 h-12 w-full rounded-control border border-line bg-card px-3 text-body text-ink"
            />
          </div>
          <div>
            <label
              htmlFor="invoice-customer"
              className="block text-small font-semibold text-ink"
            >
              {strings.invoices.customer}
            </label>
            <select
              id="invoice-customer"
              name="customerId"
              defaultValue={filters.customerId}
              className="mt-1.5 h-12 w-full rounded-control border border-line bg-card px-3 text-body text-ink"
            >
              <option value="">{strings.invoices.allCustomers}</option>
              {customers.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="invoice-search"
              className="block text-small font-semibold text-ink"
            >
              {strings.invoices.search}
            </label>
            <input
              id="invoice-search"
              name="q"
              type="search"
              defaultValue={filters.q}
              placeholder={strings.invoices.searchPlaceholder}
              className="mt-1.5 h-12 w-full rounded-control border border-line bg-card px-3 text-body text-ink"
            />
          </div>
        </div>

        {rangeError ? (
          <p className="mt-3 text-small text-danger" role="alert">
            {rangeError}
          </p>
        ) : null}

        <button
          type="submit"
          className="mt-4 min-h-touch rounded-control bg-primary px-4 text-body font-bold text-white"
        >
          {strings.invoices.apply}
        </button>
      </form>

      {rangeError ? null : visible.length === 0 ? (
        <div className="rounded-card border border-line bg-card p-5 md:p-6">
          <h2 className="text-body font-bold text-ink">
            {strings.invoices.emptyTitle}
          </h2>
          <p className="mt-1 text-muted">{strings.invoices.emptyBody}</p>
        </div>
      ) : (
        <section className="rounded-card border border-line bg-card p-4 md:p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-body font-bold text-ink">
              {strings.invoices.title}
            </h2>
            <p className="text-small font-semibold text-muted">
              {fmt(strings.invoices.count, { count: visible.length })}
            </p>
          </div>

          <div className="mt-3 hidden overflow-x-auto md:block">
            <table className="w-full text-table">
              <thead>
                <tr className="border-b border-row text-left text-small text-muted">
                  <th className="pb-2 pr-3 font-semibold">
                    {strings.invoices.columns.date}
                  </th>
                  <th className="pb-2 pr-3 font-semibold">
                    {strings.invoices.columns.number}
                  </th>
                  <th className="pb-2 pr-3 font-semibold">
                    {strings.invoices.columns.customer}
                  </th>
                  <th className="pb-2 pr-3 font-semibold">
                    {strings.invoices.columns.type}
                  </th>
                  <th className="pb-2 pr-3 text-right font-semibold">
                    {strings.invoices.columns.total}
                  </th>
                  <th className="pb-2 font-semibold">
                    {strings.invoices.columns.status}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-row">
                {visible.map((invoice) => (
                  <tr key={invoice.id}>
                    <td className="py-3 pr-3 align-top text-muted">
                      {formatAddisDate(
                        addisToday(new Date(invoice.issuedAt)),
                        locale,
                      )}
                    </td>
                    <td className="py-3 pr-3 align-top">
                      <Link
                        href={`/invoices/${invoice.id}`}
                        className="font-bold text-primary underline"
                      >
                        {invoice.number}
                      </Link>
                    </td>
                    <td className="py-3 pr-3 align-top">
                      <p className="font-semibold text-ink">
                        {invoice.customerName ?? strings.invoices.walkIn}
                      </p>
                    </td>
                    <td className="py-3 pr-3 align-top text-muted">
                      <p>{invoice.type}</p>
                      {invoice.type === "Cash" && invoice.paymentMethod ? (
                        <div className="mt-1 text-small">
                          <p>
                            {paymentMethodLabel(invoice.paymentMethod)}
                            {invoice.receivingAccountName
                              ? ` · ${invoice.receivingAccountName}`
                              : ""}
                          </p>
                          {invoice.paymentReference ? (
                            <p className="mt-0.5">
                              {invoice.paymentReference}
                            </p>
                          ) : null}
                        </div>
                      ) : null}
                    </td>
                    <td className="py-3 pr-3 text-right align-top font-semibold tabular-nums text-ink">
                      {formatEtb(invoice.total, locale)}
                    </td>
                    <td className="py-3 align-top">
                      <InvoiceStatus invoice={invoice} strings={strings} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="mt-3 divide-y divide-row md:hidden">
            {visible.map((invoice) => (
              <li key={invoice.id} className="py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      href={`/invoices/${invoice.id}`}
                      className="font-bold text-primary underline"
                    >
                      {invoice.number}
                    </Link>
                    <p className="mt-1 text-small text-muted">
                      {formatAddisDate(
                        addisToday(new Date(invoice.issuedAt)),
                        locale,
                      )}{" "}
                      · {invoice.type}
                      {invoice.type === "Cash" && invoice.paymentMethod
                        ? ` · ${paymentMethodLabel(invoice.paymentMethod)}`
                        : ""}
                    </p>
                    <p className="mt-1 break-words font-semibold text-ink">
                      {invoice.customerName ?? strings.invoices.walkIn}
                    </p>
                  </div>
                  <p className="shrink-0 font-bold tabular-nums text-ink">
                    {formatEtb(invoice.total, locale)}
                  </p>
                </div>
                <div className="mt-2">
                  <InvoiceStatus invoice={invoice} strings={strings} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
