"use client";

import Link from "next/link";
import { StatusPill } from "@/components/status-pill";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { Field } from "@/components/ui/field";
import { FilterStrip } from "@/components/ui/filter-strip";
import { PageHeader } from "@/components/ui/page-header";
import type { CustomerSummary, InvoiceListItem } from "@/lib/api/types";
import { addisToday, formatAddisDate } from "@/lib/dates";
import {
  filterInvoicesByText,
  type HistoryFilters,
} from "@/lib/history";
import { formatEtb } from "@/lib/money";
import { paymentMethodLabel } from "@/lib/payment-methods";
import { strings } from "@/lib/strings";

type InvoiceHistoryProps = {
  invoices: InvoiceListItem[];
  customers: CustomerSummary[];
  filters: HistoryFilters;
  rangeError: string | null;
};

function paymentDetail(invoice: InvoiceListItem): string {
  if (invoice.type !== "Cash" || !invoice.paymentMethod) return "";
  return [
    paymentMethodLabel(invoice.paymentMethod),
    invoice.receivingAccountName,
    invoice.paymentReference,
  ]
    .filter(Boolean)
    .join(" · ");
}

function InvoiceStatus({ invoice }: { invoice: InvoiceListItem }) {
  if (!invoice.voided) return <span className="text-muted">—</span>;

  return (
    <span
      title={
        invoice.voidReason
          ? strings.invoices.voidedReason(invoice.voidReason)
          : undefined
      }
    >
      <StatusPill tone="neutral">{strings.invoices.voided}</StatusPill>
    </span>
  );
}

const columns: DataTableColumn<InvoiceListItem>[] = [
  {
    key: "date",
    header: strings.invoices.columns.date,
    cell: (invoice) =>
      formatAddisDate(addisToday(new Date(invoice.issuedAt))),
    className: "text-muted",
    width: "7.5rem",
  },
  {
    key: "number",
    header: strings.invoices.columns.number,
    cell: (invoice) => (
      <Link
        href={`/invoices/${invoice.id}`}
        title={invoice.number}
        className="block truncate font-bold text-primary underline-offset-2 hover:underline"
      >
        {invoice.number}
      </Link>
    ),
    title: (invoice) => invoice.number,
    width: "8.5rem",
  },
  {
    key: "customer",
    header: strings.invoices.columns.customer,
    cell: (invoice) => (
      <span
        title={invoice.customerName ?? strings.invoices.walkIn}
        className="block truncate font-semibold text-ink"
      >
        {invoice.customerName ?? strings.invoices.walkIn}
      </span>
    ),
    title: (invoice) => invoice.customerName ?? strings.invoices.walkIn,
  },
  {
    key: "type",
    header: strings.invoices.columns.type,
    cell: (invoice) => {
      const detail = paymentDetail(invoice);
      return (
        <span className="block truncate text-ink">
          {invoice.type}
          {detail ? <span className="text-muted"> · {detail}</span> : null}
        </span>
      );
    },
    title: (invoice) => {
      const detail = paymentDetail(invoice);
      return detail ? `${invoice.type} · ${detail}` : invoice.type;
    },
    width: "12rem",
  },
  {
    key: "total",
    header: strings.invoices.columns.total,
    numeric: true,
    cell: (invoice) => (
      <span className="font-bold tabular-nums text-ink">
        {formatEtb(invoice.total)}
      </span>
    ),
    width: "7.5rem",
  },
  {
    key: "status",
    header: strings.invoices.columns.status,
    cell: (invoice) => <InvoiceStatus invoice={invoice} />,
    width: "7.5rem",
  },
];

export function InvoiceHistory({
  invoices,
  customers,
  filters,
  rangeError,
}: InvoiceHistoryProps) {
  const visible = filterInvoicesByText(invoices, filters.q);

  return (
    <div className="space-y-3">
      <PageHeader
        title={strings.invoices.title}
        hint={strings.invoices.subtitle}
      />

      <FilterStrip
        action="/invoices"
        submitLabel={strings.invoices.apply}
        error={rangeError}
        secondaryAction={
          <Link
            href="/invoices"
            className="inline-flex min-h-touch items-center text-small font-semibold text-primary underline xl:min-h-save"
          >
            {strings.invoices.clear}
          </Link>
        }
      >
        <Field label={strings.invoices.from} htmlFor="invoice-from">
          <input
            id="invoice-from"
            name="from"
            type="date"
            defaultValue={filters.from}
            className="min-h-control w-full rounded-rail border border-field bg-card px-2.5 text-body text-ink xl:text-small"
          />
        </Field>
        <Field label={strings.invoices.to} htmlFor="invoice-to">
          <input
            id="invoice-to"
            name="to"
            type="date"
            defaultValue={filters.to}
            className="min-h-control w-full rounded-rail border border-field bg-card px-2.5 text-body text-ink xl:text-small"
          />
        </Field>
        <Field label={strings.invoices.customer} htmlFor="invoice-customer">
          <select
            id="invoice-customer"
            name="customerId"
            defaultValue={filters.customerId}
            className="min-h-control w-full rounded-rail border border-field bg-card px-2.5 text-body text-ink xl:text-small"
          >
            <option value="">{strings.invoices.allCustomers}</option>
            {customers.map((customer) => (
              <option key={customer.id} value={customer.id}>
                {customer.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label={strings.invoices.search} htmlFor="invoice-search">
          <input
            id="invoice-search"
            name="q"
            type="search"
            defaultValue={filters.q}
            placeholder={strings.invoices.searchPlaceholder}
            className="min-h-control w-full rounded-rail border border-field bg-card px-2.5 text-body text-ink xl:text-small"
          />
        </Field>
      </FilterStrip>

      {rangeError ? null : visible.length === 0 ? (
        <section className="rounded-card border border-line bg-card p-3">
          <h2 className="text-card-title font-bold text-ink">
            {strings.invoices.emptyTitle}
          </h2>
          <p className="mt-1 text-small text-muted">
            {strings.invoices.emptyBody}
          </p>
        </section>
      ) : (
        <section className="rounded-card border border-line bg-card">
          <div className="flex items-center justify-between gap-2 p-3">
            <h2 className="text-card-title font-bold text-ink">
              {strings.invoices.title}
            </h2>
            <p className="shrink-0 text-small font-semibold text-muted">
              {strings.invoices.count(visible.length)}
            </p>
          </div>

          <DataTable
            label={strings.invoices.title}
            columns={columns}
            rows={visible}
            rowKey={(invoice) => invoice.id}
            className="border-t border-row"
            desktopFixed
            bare
            rowClassName={(invoice) =>
              invoice.voided ? "bg-page/60" : ""
            }
            mobileRow={(invoice) => {
              const detail = paymentDetail(invoice);
              return (
                <div className="space-y-1.5 px-3 py-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        href={`/invoices/${invoice.id}`}
                        className="block truncate text-small font-bold text-primary underline-offset-2 hover:underline"
                      >
                        {invoice.number}
                      </Link>
                      <p className="truncate text-small text-muted">
                        {formatAddisDate(
                          addisToday(new Date(invoice.issuedAt)),
                        )}{" "}
                        · {invoice.type}
                        {detail ? ` · ${detail}` : ""}
                      </p>
                    </div>
                    <p className="shrink-0 text-small font-bold tabular-nums text-ink">
                      {formatEtb(invoice.total)}
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-small font-semibold text-ink">
                      {invoice.customerName ?? strings.invoices.walkIn}
                    </p>
                    <InvoiceStatus invoice={invoice} />
                  </div>
                </div>
              );
            }}
          />
        </section>
      )}
    </div>
  );
}
