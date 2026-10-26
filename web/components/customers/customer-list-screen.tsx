"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { StatusPill } from "@/components/status-pill";
import type { CustomerSummary } from "@/lib/api/types";
import { customerStatus, filterCustomers } from "@/lib/customers";
import { formatEtb } from "@/lib/money";
import { strings } from "@/lib/strings";

type CustomerListScreenProps = {
  customers: CustomerSummary[];
  canCreate: boolean;
  canViewLedger: boolean;
};

export function CustomerListScreen({
  customers,
  canCreate,
  canViewLedger,
}: CustomerListScreenProps) {
  const [query, setQuery] = useState("");
  const visible = useMemo(
    () => filterCustomers(customers, query),
    [customers, query],
  );

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-page-title font-bold text-ink">
            {strings.customers.title}
          </h1>
          <p className="mt-1 text-muted">{strings.customers.subtitle}</p>
        </div>

        {canCreate ? (
          <Link
            href="/customers/new"
            className="inline-flex min-h-touch items-center rounded-control bg-primary px-4 text-body font-bold text-white"
          >
            {strings.customers.newAction}
          </Link>
        ) : null}
      </header>

      {customers.length > 0 ? (
        <div className="max-w-md">
          <label
            htmlFor="customer-search"
            className="block text-small font-semibold text-ink"
          >
            {strings.customers.searchLabel}
          </label>
          <input
            id="customer-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={strings.customers.searchPlaceholder}
            autoComplete="off"
            className="mt-2 h-12 w-full rounded-control border border-line bg-card px-3 text-body text-ink placeholder:text-muted"
          />
        </div>
      ) : null}

      {customers.length === 0 ? (
        <section className="rounded-card border border-line bg-card p-5 md:p-6">
          <h2 className="text-body font-bold text-ink">
            {strings.customers.emptyTitle}
          </h2>
          <p className="mt-1 max-w-prose text-muted">
            {strings.customers.emptyBody}
          </p>
          {canCreate ? (
            <Link
              href="/customers/new"
              className="mt-4 inline-flex min-h-touch items-center rounded-control bg-primary px-4 text-body font-bold text-white"
            >
              {strings.customers.emptyAction}
            </Link>
          ) : null}
        </section>
      ) : null}

      {customers.length > 0 && visible.length === 0 ? (
        <p className="rounded-card border border-line bg-card p-5 text-muted">
          {strings.customers.noMatches}
        </p>
      ) : null}

      {visible.length > 0 ? (
        <>
          {/* Phone: one row per customer, thumb-sized tap targets. */}
          <ul className="space-y-3 md:hidden">
            {visible.map((customer) => {
              const status = customerStatus(customer);
              return (
                <li
                  key={customer.id}
                  className="rounded-card border border-line bg-card p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-body font-bold text-ink">
                        {canViewLedger ? (
                          <Link
                            href={`/customers/${customer.id}`}
                            className="underline decoration-line underline-offset-4"
                          >
                            {customer.name}
                          </Link>
                        ) : (
                          customer.name
                        )}
                      </p>
                      <p className="mt-0.5 text-small text-muted">
                        {customer.phone ?? "—"}
                      </p>
                    </div>
                    <StatusPill tone={status.tone}>{status.label}</StatusPill>
                  </div>

                  <p className="mt-3 text-small text-muted">
                    {strings.customers.columns.owed}
                  </p>
                  <p className="text-stat font-bold tabular-nums text-ink">
                    {formatEtb(customer.balanceOwed)}
                  </p>
                </li>
              );
            })}
          </ul>

          {/* Desktop: tabular money, right-aligned. */}
          <section className="hidden rounded-card border border-line bg-card md:block">
            <table className="w-full text-table">
              <thead>
                <tr className="border-b border-row text-left text-small text-muted">
                  <th scope="col" className="px-4 py-3 font-semibold">
                    {strings.customers.columns.customer}
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    {strings.customers.columns.phone}
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-3 text-right font-semibold"
                  >
                    {strings.customers.columns.owed}
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-3 text-right font-semibold"
                  >
                    {strings.customers.columns.status}
                  </th>
                </tr>
              </thead>
              <tbody>
                {visible.map((customer) => {
                  const status = customerStatus(customer);
                  return (
                    <tr
                      key={customer.id}
                      className="border-b border-row last:border-0"
                    >
                      <td className="px-4 py-3">
                        {canViewLedger ? (
                          <Link
                            href={`/customers/${customer.id}`}
                            className="font-semibold text-ink underline decoration-line underline-offset-4"
                          >
                            {customer.name}
                          </Link>
                        ) : (
                          <span className="font-semibold text-ink">
                            {customer.name}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-muted">
                        {customer.phone ?? "—"}
                      </td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums text-ink">
                        {formatEtb(customer.balanceOwed)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <StatusPill tone={status.tone}>
                          {status.label}
                        </StatusPill>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        </>
      ) : null}
    </div>
  );
}
