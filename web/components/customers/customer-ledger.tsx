"use client";

import Link from "next/link";
import { StatusPill } from "@/components/status-pill";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { PageHeader } from "@/components/ui/page-header";
import type { CustomerLedger, CustomerLedgerEntry } from "@/lib/api/types";
import { addisToday, formatAddisDate } from "@/lib/dates";
import { formatEtb } from "@/lib/money";
import { strings } from "@/lib/strings";

type CustomerLedgerProps = {
  ledger: CustomerLedger;
};

function EntryStatus({ entry }: { entry: CustomerLedgerEntry }) {
  if (!entry.voided) return <span className="text-muted">—</span>;

  return (
    <span
      title={
        entry.voidReason
          ? strings.ledger.voidedReason(entry.voidReason)
          : undefined
      }
    >
      <StatusPill tone="neutral">{strings.ledger.voided}</StatusPill>
    </span>
  );
}

function AgingBox({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-control border border-line bg-page/60 px-2 py-1.5">
      <p className="truncate text-small font-semibold text-muted">{label}</p>
      <p className="mt-0.5 truncate text-body font-bold tabular-nums text-ink">
        {value}
      </p>
    </div>
  );
}

const columns: DataTableColumn<CustomerLedgerEntry>[] = [
  {
    key: "date",
    header: strings.ledger.columns.date,
    cell: (entry) =>
      formatAddisDate(addisToday(new Date(entry.date))),
    className: "text-muted",
    width: "7.5rem",
  },
  {
    key: "type",
    header: strings.ledger.columns.type,
    cell: (entry) => (
      <span className="font-semibold text-ink">
        {strings.ledger.types[entry.type]}
      </span>
    ),
    width: "8rem",
  },
  {
    key: "reference",
    header: strings.ledger.columns.reference,
    cell: (entry) => (
      <span className="block truncate text-small text-muted" title={entry.reference}>
        {entry.reference}
      </span>
    ),
    title: (entry) => entry.reference,
  },
  {
    key: "amount",
    header: strings.ledger.columns.amount,
    numeric: true,
    cell: (entry) => (
      <span className="font-semibold tabular-nums text-ink">
        {formatEtb(entry.amount)}
      </span>
    ),
    width: "7.5rem",
  },
  {
    key: "balance",
    header: strings.ledger.columns.balance,
    numeric: true,
    cell: (entry) => (
      <span className="tabular-nums text-ink">{formatEtb(entry.balance)}</span>
    ),
    width: "7.5rem",
  },
  {
    key: "status",
    header: strings.ledger.columns.status,
    cell: (entry) => <EntryStatus entry={entry} />,
    width: "6.5rem",
  },
];

export function CustomerLedgerView({ ledger }: CustomerLedgerProps) {
  const { customer, aging } = ledger;

  return (
    <div className="space-y-3">
      <PageHeader
        title={customer.name}
        hint={
          <span>
            {customer.phone ?? strings.ledger.noPhone} ·{" "}
            {customer.creditLimit === null
              ? strings.ledger.noCreditLimit
              : `${strings.ledger.creditLimit}: ${formatEtb(
                  customer.creditLimit,
                )}`}
          </span>
        }
        actions={
          <>
            <Link
              href={`/payments/new?customerId=${customer.id}`}
              className="inline-flex min-h-save items-center rounded-control bg-primary px-3 text-small font-bold text-white"
            >
              {strings.customers.recordPayment}
            </Link>
            <Link
              href="/customers"
              className="inline-flex min-h-control items-center rounded-control border border-line px-3 text-small font-semibold text-muted"
            >
              {strings.ledger.back}
            </Link>
          </>
        }
      />

      <section className="rounded-card border border-line bg-card p-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="text-small font-semibold text-muted">
              {strings.ledger.balance}
            </p>
            <p className="mt-0.5 text-stat font-bold tabular-nums text-ink">
              {formatEtb(ledger.balance)}
            </p>
          </div>
          <div className="text-right">
            {ledger.customerCredit > 0 ? (
              <p className="text-small font-semibold text-primary">
                {strings.ledger.customerCredit}:{" "}
                {formatEtb(ledger.customerCredit)}
              </p>
            ) : null}
            <p className="text-small text-muted">
              {strings.ledger.asOf(
                formatAddisDate(addisToday(new Date(ledger.asOf))),
              )}
            </p>
            {aging.overdue > 0 ? (
              <p className="text-small font-bold text-danger">
                {strings.ledger.overdue}: {formatEtb(aging.overdue)}
              </p>
            ) : null}
          </div>
        </div>

        <div className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-4">
          <AgingBox
            label={strings.ledger.aging0}
            value={formatEtb(aging.days0To30)}
          />
          <AgingBox
            label={strings.ledger.aging31}
            value={formatEtb(aging.days31To60)}
          />
          <AgingBox
            label={strings.ledger.aging61}
            value={formatEtb(aging.days61To90)}
          />
          <AgingBox
            label={strings.ledger.aging90}
            value={formatEtb(aging.over90)}
          />
        </div>
      </section>

      <section className="rounded-card border border-line bg-card">
        <div className="flex flex-wrap items-center justify-between gap-2 p-3">
          <h2 className="text-card-title font-bold text-ink">
            {strings.ledger.entriesTitle}
          </h2>
          <p className="min-w-0 truncate text-small text-muted">
            {strings.ledger.voidedNote}
          </p>
        </div>

        <DataTable
          label={strings.ledger.entriesTitle}
          columns={columns}
          rows={ledger.entries}
          rowKey={(entry, index) =>
            `${entry.type}-${entry.reference}-${index}`
          }
          bare
          className="border-t border-row"
          desktopFixed
          empty={strings.ledger.emptyEntries}
          rowClassName={(entry) =>
            entry.voided ? "bg-page/60 text-muted opacity-70" : ""
          }
          mobileRow={(entry) => (
            <div className={`space-y-1.5 px-3 py-2 ${
              entry.voided ? "opacity-60" : ""
            }`}>
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-small font-semibold text-ink">
                  {strings.ledger.types[entry.type]}
                </p>
                <p className="shrink-0 text-small font-bold tabular-nums text-ink">
                  {formatEtb(entry.amount)}
                </p>
              </div>
              <div className="flex items-center justify-between gap-2 text-small text-muted">
                <span className="truncate">
                  {formatAddisDate(addisToday(new Date(entry.date)))} ·{" "}
                  {entry.reference}
                </span>
                <span className="shrink-0 tabular-nums">
                  {formatEtb(entry.balance)}
                </span>
              </div>
              <EntryStatus entry={entry} />
            </div>
          )}
        />
      </section>
    </div>
  );
}
