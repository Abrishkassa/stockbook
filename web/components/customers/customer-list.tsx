import Link from "next/link";
import type { CustomerSummary } from "@/lib/api/types";
import { formatEtb } from "@/lib/money";
import { fmt } from "@/lib/i18n";
import { getRequestI18n } from "@/lib/i18n/server";

type CustomerListProps = {
  customers: CustomerSummary[];
  canOpenLedger: boolean;
};

export async function CustomerList({
  customers,
  canOpenLedger,
}: CustomerListProps) {
  const { strings, locale } = await getRequestI18n();
  return (
    <div className="space-y-5">
      <header>
        <p className="text-small font-semibold text-primary">
          {strings.customers.eyebrow}
        </p>
        <h1 className="mt-1 text-page-title font-bold text-ink">
          {strings.customers.title}
        </h1>
        <p className="mt-2 max-w-prose text-muted">
          {strings.customers.subtitle}
        </p>
      </header>

      {customers.length === 0 ? (
        <div className="rounded-card border border-line bg-card p-5 md:p-6">
          <h2 className="text-body font-bold text-ink">
            {strings.customers.emptyTitle}
          </h2>
          <p className="mt-1 text-muted">{strings.customers.emptyBody}</p>
        </div>
      ) : (
        <section className="rounded-card border border-line bg-card p-4 md:p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-body font-bold text-ink">
              {strings.customers.title}
            </h2>
            <p className="text-small font-semibold text-muted">
              {fmt(strings.customers.count, { count: customers.length })}
            </p>
          </div>

          {!canOpenLedger ? (
            <p className="mt-2 text-small text-muted">
              {strings.customers.salesNoLedger}
            </p>
          ) : null}

          <div className="mt-3 hidden overflow-x-auto md:block">
            <table className="w-full text-table">
              <thead>
                <tr className="border-b border-row text-left text-small text-muted">
                  <th className="pb-2 pr-3 font-semibold">
                    {strings.customers.columns.customer}
                  </th>
                  <th className="pb-2 pr-3 font-semibold">
                    {strings.customers.columns.phone}
                  </th>
                  <th className="pb-2 pr-3 text-right font-semibold">
                    {strings.customers.columns.owed}
                  </th>
                  <th className="pb-2 pr-3 text-right font-semibold">
                    {strings.customers.columns.overdue}
                  </th>
                  <th className="pb-2 pr-3 text-right font-semibold">
                    {strings.customers.columns.credit}
                  </th>
                  <th className="pb-2 font-semibold">
                    <span className="sr-only">{strings.customers.ledger}</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-row">
                {customers.map((customer) => (
                  <tr key={customer.id}>
                    <td className="py-3 pr-3 align-top">
                      {canOpenLedger ? (
                        <Link
                          href={`/customers/${customer.id}`}
                          className="font-bold text-primary underline"
                        >
                          {customer.name}
                        </Link>
                      ) : (
                        <span className="font-bold text-ink">
                          {customer.name}
                        </span>
                      )}
                      <p className="mt-1 text-small text-muted">
                        {customer.creditLimit === null
                          ? strings.customers.noCreditLimit
                          : fmt(strings.customers.creditLimit, {
                              amount: formatEtb(customer.creditLimit, locale),
                            })}
                      </p>
                    </td>
                    <td className="py-3 pr-3 align-top text-muted">
                      {customer.phone ?? strings.customers.noPhone}
                    </td>
                    <td className="py-3 pr-3 text-right align-top font-bold tabular-nums text-ink">
                      {formatEtb(customer.balanceOwed, locale)}
                    </td>
                    <td
                      className={`py-3 pr-3 text-right align-top font-semibold tabular-nums ${
                        customer.overdue > 0 ? "text-danger" : "text-muted"
                      }`}
                    >
                      {formatEtb(customer.overdue, locale)}
                    </td>
                    <td className="py-3 pr-3 text-right align-top tabular-nums text-muted">
                      {formatEtb(customer.customerCredit, locale)}
                    </td>
                    <td className="py-3 align-top text-right">
                      {canOpenLedger ? (
                        <Link
                          href={`/customers/${customer.id}`}
                          className="inline-flex min-h-touch items-center text-small font-semibold text-primary underline"
                        >
                          {strings.customers.ledger}
                        </Link>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="mt-3 divide-y divide-row md:hidden">
            {customers.map((customer) => (
              <li key={customer.id} className="py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    {canOpenLedger ? (
                      <Link
                        href={`/customers/${customer.id}`}
                        className="break-words font-bold text-primary underline"
                      >
                        {customer.name}
                      </Link>
                    ) : (
                      <p className="break-words font-bold text-ink">
                        {customer.name}
                      </p>
                    )}
                    <p className="mt-1 text-small text-muted">
                      {customer.phone ?? strings.customers.noPhone}
                    </p>
                    {customer.overdue > 0 ? (
                      <p className="mt-1 text-small font-semibold text-danger">
                        {strings.customers.columns.overdue}:{" "}
                        {formatEtb(customer.overdue, locale)}
                      </p>
                    ) : null}
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-bold tabular-nums text-ink">
                      {formatEtb(customer.balanceOwed, locale)}
                    </p>
                    <p className="mt-1 text-small text-muted">
                      {strings.customers.columns.owed}
                    </p>
                  </div>
                </div>
                {canOpenLedger ? (
                  <Link
                    href={`/customers/${customer.id}`}
                    className="mt-2 inline-flex min-h-touch items-center text-small font-semibold text-primary underline"
                  >
                    {strings.customers.ledger}
                  </Link>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
