"use client";

import Link from "next/link";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { PageHeader } from "@/components/ui/page-header";
import type { CustomerSummary } from "@/lib/api/types";
import { formatEtb } from "@/lib/money";
import { strings } from "@/lib/strings";

type CustomerListProps = {
  customers: CustomerSummary[];
  canOpenLedger: boolean;
  canCreate: boolean;
};

const rowActionClass =
  "inline-flex min-h-remove items-center rounded-action border border-line px-2 text-small font-semibold text-primary hover:bg-page";

function customerColumns(
  canOpenLedger: boolean,
): DataTableColumn<CustomerSummary>[] {
  return [
    {
      key: "customer",
      header: strings.customers.columns.customer,
      cell: (customer) =>
        canOpenLedger ? (
          <Link
            href={`/customers/${customer.id}`}
            title={customer.name}
            className="block truncate font-bold text-primary underline-offset-2 hover:underline"
          >
            {customer.name}
          </Link>
        ) : (
          <span
            title={customer.name}
            className="block truncate font-bold text-ink"
          >
            {customer.name}
          </span>
        ),
      title: (customer) => customer.name,
    },
    {
      key: "phone",
      header: strings.customers.columns.phone,
      cell: (customer) => (
        <span className="block truncate text-small text-muted">
          {customer.phone ?? strings.customers.noPhone}
        </span>
      ),
      width: "8rem",
    },
    {
      key: "owed",
      header: strings.customers.columns.owed,
      numeric: true,
      cell: (customer) => (
        <span className="font-bold tabular-nums text-ink">
          {formatEtb(customer.balanceOwed)}
        </span>
      ),
      width: "7.5rem",
    },
    {
      key: "overdue",
      header: strings.customers.columns.overdue,
      numeric: true,
      cell: (customer) => (
        <span
          className={`font-semibold tabular-nums ${
            customer.overdue > 0 ? "text-danger" : "text-muted"
          }`}
        >
          {formatEtb(customer.overdue)}
        </span>
      ),
      width: "7.5rem",
    },
    {
      key: "credit",
      header: strings.customers.columns.credit,
      numeric: true,
      cell: (customer) => (
        <span className="tabular-nums text-muted">
          {formatEtb(customer.customerCredit)}
        </span>
      ),
      width: "7rem",
    },
    {
      key: "creditLimit",
      header: strings.customers.columns.creditLimit,
      numeric: true,
      cell: (customer) => (
        <span
          title={
            customer.creditLimit === null
              ? strings.customers.noCreditLimit
              : formatEtb(customer.creditLimit)
          }
          className="block truncate text-small text-muted"
        >
          {customer.creditLimit === null
            ? strings.customers.noCreditLimit
            : formatEtb(customer.creditLimit)}
        </span>
      ),
      width: "8.5rem",
    },
    {
      key: "actions",
      header: <span className="sr-only">{strings.customers.recordPayment}</span>,
      cell: (customer) => (
        <span className="flex items-center justify-end gap-1.5">
          {canOpenLedger ? (
            <Link
              href={`/customers/${customer.id}`}
              aria-label={`${strings.customers.ledger}: ${customer.name}`}
              className={rowActionClass}
            >
              {strings.customers.ledger}
            </Link>
          ) : null}
          <Link
            href={`/payments/new?customerId=${customer.id}`}
            aria-label={`${strings.customers.recordPayment}: ${customer.name}`}
            className="inline-flex min-h-remove items-center rounded-action border border-primary/30 bg-primary-tint px-2 text-small font-bold text-primary hover:bg-primary/10"
          >
            {strings.customers.recordPayment}
          </Link>
        </span>
      ),
      headerClassName: "w-48",
      className: "text-right",
      width: "13rem",
    },
  ];
}

export function CustomerList({
  customers,
  canOpenLedger,
  canCreate,
}: CustomerListProps) {
  const columns = customerColumns(canOpenLedger);

  return (
    <div className="space-y-3">
      <PageHeader
        title={strings.customers.title}
        hint={`${strings.customers.subtitle} · ${strings.customers.count(
          customers.length,
        )}`}
        actions={
          canCreate ? (
            <Link
              href="/customers/new"
              className="inline-flex min-h-save items-center rounded-control bg-primary px-3 text-small font-bold text-white"
            >
              {strings.customers.add}
            </Link>
          ) : undefined
        }
      />

      {customers.length === 0 ? (
        <section className="rounded-card border border-line bg-card p-3">
          <h2 className="text-card-title font-bold text-ink">
            {strings.customers.emptyTitle}
          </h2>
          <p className="mt-1 max-w-prose text-small text-muted">
            {strings.customers.emptyBody}
          </p>
          {canCreate ? (
            <Link
              href="/customers/new"
              className="mt-3 inline-flex min-h-control items-center rounded-control bg-primary px-3 text-small font-bold text-white"
            >
              {strings.customers.add}
            </Link>
          ) : null}
        </section>
      ) : (
        <DataTable
          label={strings.customers.title}
          columns={columns}
          rows={customers}
          rowKey={(customer) => customer.id}
          desktopFixed
          mobileRow={(customer) => (
            <div className="space-y-2 px-3 py-2">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  {canOpenLedger ? (
                    <Link
                      href={`/customers/${customer.id}`}
                      className="block truncate text-small font-bold text-primary underline-offset-2 hover:underline"
                    >
                      {customer.name}
                    </Link>
                  ) : (
                    <p className="truncate text-small font-bold text-ink">
                      {customer.name}
                    </p>
                  )}
                  <p className="truncate text-small text-muted">
                    {customer.phone ?? strings.customers.noPhone}
                  </p>
                  {customer.overdue > 0 ? (
                    <p className="text-small font-semibold text-danger">
                      {strings.customers.columns.overdue}:{" "}
                      {formatEtb(customer.overdue)}
                    </p>
                  ) : null}
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-small font-bold tabular-nums text-ink">
                    {formatEtb(customer.balanceOwed)}
                  </p>
                  <p className="text-small text-muted">
                    {strings.customers.columns.owed}
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                {canOpenLedger ? (
                  <Link
                    href={`/customers/${customer.id}`}
                    className="inline-flex min-h-touch items-center rounded-control border border-line px-3 text-small font-semibold text-primary"
                  >
                    {strings.customers.ledger}
                  </Link>
                ) : null}
                <Link
                  href={`/payments/new?customerId=${customer.id}`}
                  className="inline-flex min-h-touch items-center rounded-control border border-primary/30 bg-primary-tint px-3 text-small font-bold text-primary"
                >
                  {strings.customers.recordPayment}
                </Link>
              </div>
            </div>
          )}
        />
      )}

      {!canOpenLedger ? (
        <p className="text-small text-muted">{strings.customers.salesNoLedger}</p>
      ) : null}
    </div>
  );
}
