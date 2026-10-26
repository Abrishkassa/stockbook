import Link from "next/link";
import { StatusPill } from "@/components/status-pill";
import type { CustomerLedger, PaymentResponse } from "@/lib/api/types";
import {
  customerStatus,
  entryAmountLabel,
  ledgerEntryLabel,
  newestFirst,
  paymentMethodLabel,
  runningBalanceLabel,
} from "@/lib/customers";
import { addisDateFromInstant, formatAddisShortDate } from "@/lib/dates";
import { formatEtb } from "@/lib/money";
import { strings } from "@/lib/strings";

type LedgerScreenProps = {
  ledger: CustomerLedger;
  savedPayment: PaymentResponse | null;
  savedFallback: boolean;
};

export function LedgerScreen({
  ledger,
  savedPayment,
  savedFallback,
}: LedgerScreenProps) {
  const status = customerStatus({
    overdue: ledger.aging.overdue,
    customerCredit: ledger.customerCredit,
  });
  const entries = newestFirst(ledger.entries);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            href="/customers"
            className="text-small font-semibold text-primary underline underline-offset-4"
          >
            {strings.customers.ledger.back}
          </Link>
          <h1 className="mt-2 text-page-title font-bold text-ink">
            {ledger.customer.name}
          </h1>
          <p className="mt-1 text-muted">
            {ledger.customer.phone ?? "—"}
          </p>
          <div className="mt-3">
            <StatusPill tone={status.tone}>{status.label}</StatusPill>
          </div>
        </div>

        <Link
          href={`/customers/${ledger.customer.id}/payments/new`}
          className="inline-flex min-h-touch items-center rounded-control bg-primary px-4 text-body font-bold text-white"
        >
          {strings.customers.ledger.recordPayment}
        </Link>
      </header>

      {savedPayment ? (
        <p
          role="status"
          className="rounded-card border border-primary-tint bg-primary-tint p-4 text-body font-semibold text-primary"
        >
          {strings.customers.payment.savedSummary(
            formatEtb(savedPayment.amount),
            // The API returns the stored method token, not a label.
            paymentMethodLabel(savedPayment.method),
            formatAddisShortDate(addisDateFromInstant(savedPayment.receivedAt)),
          )}
        </p>
      ) : savedFallback ? (
        <p
          role="status"
          className="rounded-card border border-primary-tint bg-primary-tint p-4 text-body font-semibold text-primary"
        >
          {strings.customers.ledger.savedFallback}
        </p>
      ) : null}

      <section className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-card border border-line bg-card p-4 sm:col-span-2">
          <p className="text-small font-semibold text-muted">
            {strings.customers.ledger.balanceOwed}
          </p>
          <p className="mt-1 text-hero font-bold tabular-nums text-ink md:text-hero-lg">
            {formatEtb(ledger.balance)}
          </p>
        </div>

        <div className="rounded-card border border-line bg-card p-4">
          <p className="text-small font-semibold text-muted">
            {strings.customers.ledger.creditLine}
          </p>
          <p className="mt-1 text-stat font-bold tabular-nums text-ink">
            {formatEtb(ledger.customerCredit)}
          </p>
        </div>
      </section>

      <section className="rounded-card border border-line bg-card p-4 md:p-5">
        <h2 className="text-body font-bold text-ink">
          {strings.customers.ledger.agingTitle}
        </h2>
        <dl className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
          <AgingBucket
            label={strings.customers.ledger.bucket0To30}
            amount={ledger.aging.days0To30}
          />
          <AgingBucket
            label={strings.customers.ledger.bucket31To60}
            amount={ledger.aging.days31To60}
            overdue
          />
          <AgingBucket
            label={strings.customers.ledger.bucket61To90}
            amount={ledger.aging.days61To90}
            overdue
          />
          <AgingBucket
            label={strings.customers.ledger.bucketOver90}
            amount={ledger.aging.over90}
            overdue
          />
        </dl>
      </section>

      <section>
        <h2 className="text-body font-bold text-ink">
          {strings.customers.ledger.activity}
        </h2>

        {entries.length === 0 ? (
          <p className="mt-3 rounded-card border border-line bg-card p-5 text-muted">
            {strings.customers.ledger.noActivity}
          </p>
        ) : (
          <>
            <ul className="mt-3 space-y-3 md:hidden">
              {entries.map((entry, index) => {
                const muted = !entry.affectsBalance;
                return (
                  <li
                    key={`${entry.date}-${entry.reference}-${index}`}
                    className="rounded-card border border-line bg-card p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p
                          className={`text-body font-semibold ${
                            muted ? "text-muted" : "text-ink"
                          }`}
                        >
                          {ledgerEntryLabel(entry.type)}
                        </p>
                        <p className="mt-0.5 text-small text-muted">
                          {formatAddisShortDate(
                            addisDateFromInstant(entry.date),
                          )}{" "}
                          · {entry.reference}
                        </p>
                        {muted ? (
                          <p className="mt-1 text-small text-muted">
                            {strings.customers.ledger.paidInCash}
                          </p>
                        ) : null}
                      </div>
                      <p
                        className={`shrink-0 text-body font-bold tabular-nums ${
                          muted ? "text-muted" : "text-ink"
                        }`}
                      >
                        {entryAmountLabel(entry)}
                      </p>
                    </div>
                    <p className="mt-2 text-small text-muted">
                      {strings.customers.ledger.balance}:{" "}
                      <span className="font-semibold tabular-nums text-ink">
                        {runningBalanceLabel(entry.balance)}
                      </span>
                    </p>
                  </li>
                );
              })}
            </ul>

            <div className="mt-3 hidden rounded-card border border-line bg-card md:block">
              <table className="w-full text-table">
                <thead>
                  <tr className="border-b border-row text-left text-small text-muted">
                    <th scope="col" className="px-4 py-3 font-semibold">
                      {strings.customers.ledger.date}
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      {strings.customers.ledger.entry}
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      {strings.customers.ledger.reference}
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-3 text-right font-semibold"
                    >
                      {strings.customers.ledger.amount}
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-3 text-right font-semibold"
                    >
                      {strings.customers.ledger.balance}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((entry, index) => {
                    const muted = !entry.affectsBalance;
                    return (
                      <tr
                        key={`${entry.date}-${entry.reference}-${index}`}
                        className="border-b border-row last:border-0"
                      >
                        <td className="px-4 py-3 whitespace-nowrap text-muted">
                          {formatAddisShortDate(
                            addisDateFromInstant(entry.date),
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`font-semibold ${
                              muted ? "text-muted" : "text-ink"
                            }`}
                          >
                            {ledgerEntryLabel(entry.type)}
                          </span>
                          {muted ? (
                            <span className="mt-0.5 block text-small text-muted">
                              {strings.customers.ledger.paidInCash}
                            </span>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 text-muted">
                          {entry.reference}
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-bold tabular-nums ${
                            muted ? "text-muted" : "text-ink"
                          }`}
                        >
                          {entryAmountLabel(entry)}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums text-ink">
                          {runningBalanceLabel(entry.balance)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

type AgingBucketProps = {
  label: string;
  amount: number;
  overdue?: boolean;
};

function AgingBucket({ label, amount, overdue = false }: AgingBucketProps) {
  const late = overdue && amount > 0;

  return (
    <div className="rounded-control bg-page px-3 py-3">
      <dt className="text-small font-semibold text-muted">{label}</dt>
      <dd
        className={`mt-1 text-body font-bold tabular-nums ${
          late ? "text-danger" : "text-ink"
        }`}
      >
        {formatEtb(amount)}
      </dd>
    </div>
  );
}
