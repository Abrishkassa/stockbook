import Link from "next/link";
import { StatusPill } from "@/components/status-pill";
import type { CustomerLedger, CustomerLedgerEntry } from "@/lib/api/types";
import { addisToday, formatAddisDate } from "@/lib/dates";
import { formatEtb } from "@/lib/money";
import { fmt } from "@/lib/i18n";
import { getRequestI18n } from "@/lib/i18n/server";
import type { Locale, Strings } from "@/lib/i18n/types";

type CustomerLedgerProps = {
  ledger: CustomerLedger;
};

function EntryStatus({
  entry,
  strings,
}: {
  entry: CustomerLedgerEntry;
  strings: Strings;
}) {
  if (!entry.voided) return <span className="text-muted">—</span>;

  return (
    <div className="space-y-1">
      <StatusPill tone="neutral">{strings.ledger.voided}</StatusPill>
      {entry.voidReason ? (
        <p className="max-w-xs whitespace-pre-wrap break-words text-small text-muted">
          {fmt(strings.ledger.voidedReason, { reason: entry.voidReason })}
        </p>
      ) : null}
    </div>
  );
}

function AgingBox({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-control border border-line bg-page/60 p-3">
      <p className="text-small font-semibold text-muted">{label}</p>
      <p className="mt-1 font-bold tabular-nums text-ink">{value}</p>
    </div>
  );
}

export async function CustomerLedgerView({ ledger }: CustomerLedgerProps) {
  const { strings, locale } = await getRequestI18n();
  const { customer, aging } = ledger;

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link
            href="/customers"
            className="text-small font-semibold text-primary underline"
          >
            {strings.ledger.back}
          </Link>
          <p className="mt-3 text-small font-semibold text-primary">
            {strings.ledger.eyebrow}
          </p>
          <h1 className="mt-1 break-words text-page-title font-bold text-ink">
            {customer.name}
          </h1>
          <p className="mt-1 text-muted">
            {customer.phone ?? strings.ledger.noPhone} ·{" "}
            {customer.creditLimit === null
              ? strings.ledger.noCreditLimit
              : `${strings.ledger.creditLimit}: ${formatEtb(customer.creditLimit, locale)}`}
          </p>
          <p className="mt-1 text-small text-muted">
            {fmt(strings.ledger.asOf, {
              date: formatAddisDate(
                addisToday(new Date(ledger.asOf)),
                locale,
              ),
            })}
          </p>
        </div>
        <div className="text-right">
          <p className="text-small font-semibold text-muted">
            {strings.ledger.balance}
          </p>
          <p className="mt-1 text-stat font-bold tabular-nums text-ink">
            {formatEtb(ledger.balance, locale)}
          </p>
          {ledger.customerCredit > 0 ? (
            <p className="mt-1 text-small font-semibold text-primary">
              {strings.ledger.customerCredit}:{" "}
              {formatEtb(ledger.customerCredit, locale)}
            </p>
          ) : null}
        </div>
      </header>

      <section className="rounded-card border border-line bg-card p-4 md:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-body font-bold text-ink">
            {strings.ledger.agingTitle}
          </h2>
          {aging.overdue > 0 ? (
            <p className="text-small font-bold text-danger">
              {strings.ledger.overdue}: {formatEtb(aging.overdue, locale)}
            </p>
          ) : null}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
          <AgingBox
            label={strings.ledger.aging0}
            value={formatEtb(aging.days0To30, locale)}
          />
          <AgingBox
            label={strings.ledger.aging31}
            value={formatEtb(aging.days31To60, locale)}
          />
          <AgingBox
            label={strings.ledger.aging61}
            value={formatEtb(aging.days61To90, locale)}
          />
          <AgingBox
            label={strings.ledger.aging90}
            value={formatEtb(aging.over90, locale)}
          />
        </div>
      </section>

      <section className="rounded-card border border-line bg-card p-4 md:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-body font-bold text-ink">
            {strings.ledger.entriesTitle}
          </h2>
          <p className="text-small text-muted">
            {strings.ledger.voidedNote}
          </p>
        </div>

        {ledger.entries.length === 0 ? (
          <p className="mt-3 text-muted">{strings.ledger.emptyEntries}</p>
        ) : (
          <>
            <div className="mt-3 hidden overflow-x-auto md:block">
              <table className="w-full text-table">
                <thead>
                  <tr className="border-b border-row text-left text-small text-muted">
                    <th className="pb-2 pr-3 font-semibold">
                      {strings.ledger.columns.date}
                    </th>
                    <th className="pb-2 pr-3 font-semibold">
                      {strings.ledger.columns.type}
                    </th>
                    <th className="pb-2 pr-3 font-semibold">
                      {strings.ledger.columns.reference}
                    </th>
                    <th className="pb-2 pr-3 text-right font-semibold">
                      {strings.ledger.columns.amount}
                    </th>
                    <th className="pb-2 pr-3 text-right font-semibold">
                      {strings.ledger.columns.balance}
                    </th>
                    <th className="pb-2 font-semibold">
                      {strings.ledger.columns.status}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-row">
                  {ledger.entries.map((entry, index) => (
                    <tr
                      key={`${entry.type}-${entry.reference}-${index}`}
                      className={
                        entry.voided ? "bg-page/60 text-muted opacity-70" : ""
                      }
                    >
                      <td className="py-3 pr-3 align-top text-muted">
                        {formatAddisDate(
                          addisToday(new Date(entry.date)),
                          locale,
                        )}
                      </td>
                      <td className="py-3 pr-3 align-top font-semibold text-ink">
                        {strings.ledger.types[entry.type]}
                      </td>
                      <td className="py-3 pr-3 align-top text-muted">
                        {entry.reference}
                      </td>
                      <td className="py-3 pr-3 text-right align-top font-semibold tabular-nums text-ink">
                        {formatEtb(entry.amount, locale)}
                      </td>
                      <td className="py-3 pr-3 text-right align-top tabular-nums text-ink">
                        {formatEtb(entry.balance, locale)}
                      </td>
                      <td className="py-3 align-top">
                        <EntryStatus entry={entry} strings={strings} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ul className="mt-3 divide-y divide-row md:hidden">
              {ledger.entries.map((entry, index) => (
                <li
                  key={`${entry.type}-${entry.reference}-${index}`}
                  className={`py-3 ${entry.voided ? "opacity-60" : ""}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-ink">
                        {strings.ledger.types[entry.type]}
                      </p>
                      <p className="mt-1 text-small text-muted">
                        {formatAddisDate(
                          addisToday(new Date(entry.date)),
                          locale,
                        )}{" "}
                        · {entry.reference}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-semibold tabular-nums text-ink">
                        {formatEtb(entry.amount, locale)}
                      </p>
                      <p className="mt-1 text-small tabular-nums text-muted">
                        {formatEtb(entry.balance, locale)}
                      </p>
                    </div>
                  </div>
                  <div className="mt-2">
                    <EntryStatus entry={entry} strings={strings} />
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
