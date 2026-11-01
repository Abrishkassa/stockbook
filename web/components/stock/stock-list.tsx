"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { StatusPill } from "@/components/status-pill";
import type { ItemListItem } from "@/lib/api/types";
import { formatQuantity } from "@/lib/quantity";
import {
  filterItems,
  sellingUnitText,
} from "@/lib/stock";
import { fmt } from "@/lib/i18n";
import { useI18n, useStrings } from "@/lib/i18n/client";
import type { Locale, Strings } from "@/lib/i18n/types";

type StockListProps = {
  items: ItemListItem[];
  canWrite: boolean;
  canSeeMovements: boolean;
};

function SellingUnits({ item, strings }: { item: ItemListItem; strings: Strings }) {
  if (item.sellingUnits.length === 0) {
    return (
      <span className="text-small text-muted">
        {strings.stock.noSellingUnits}
      </span>
    );
  }

  return (
    <ul className="space-y-1 text-small text-muted">
      {item.sellingUnits.map((unit) => (
        <li key={unit.unitName}>{sellingUnitText(item, unit, strings)}</li>
      ))}
    </ul>
  );
}

function LowPill({ item, strings }: { item: ItemListItem; strings: Strings }) {
  if (!item.isLow) return null;
  return (
    <StatusPill tone="warning">
      {fmt(strings.stock.lowPill, {
        quantity: formatQuantity(item.balance),
        unit: item.baseUnit,
      })}
    </StatusPill>
  );
}

export function StockList({
  items,
  canWrite,
  canSeeMovements,
}: StockListProps) {
  const strings = useStrings();
  const { locale } = useI18n();
  const [query, setQuery] = useState("");
  const sorted = useMemo(
    () =>
      [...items].sort((a, b) => {
        if (a.isLow !== b.isLow) return a.isLow ? -1 : 1;
        return a.name.localeCompare(b.name, locale);
      }),
    [items, locale],
  );
  const visible = useMemo(
    () => filterItems(sorted, query, locale),
    [query, sorted, locale],
  );
  const lowCount = items.filter((item) => item.isLow).length;

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-small font-semibold text-primary">
            {strings.stock.eyebrow}
          </p>
          <h1 className="mt-1 text-page-title font-bold text-ink">
            {strings.stock.title}
          </h1>
          <p className="mt-2 max-w-prose text-muted">
            {strings.stock.subtitle}
          </p>
        </div>

        {canWrite || canSeeMovements ? (
          <div className="flex flex-wrap gap-2">
            {canSeeMovements ? (
              <Link
                href="/stock/movements"
                className="inline-flex min-h-touch items-center rounded-control border border-line px-4 text-body font-semibold text-ink"
              >
                {strings.stock.viewMovements}
              </Link>
            ) : null}
            {canWrite ? (
              <>
                <Link
                  href="/stock/receive"
                  className="inline-flex min-h-touch items-center rounded-control border border-primary/30 bg-primary-tint px-4 text-body font-bold text-primary"
                >
                  {strings.stock.receiveStock}
                </Link>
                <Link
                  href="/stock/new"
                  className="inline-flex min-h-touch items-center rounded-control bg-primary px-4 text-body font-bold text-white"
                >
                  {strings.stock.addItem}
                </Link>
              </>
            ) : null}
          </div>
        ) : null}
      </header>

      <section
        aria-label={strings.stock.searchLabel}
        className="rounded-card border border-line bg-card p-4 md:p-5"
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0 flex-1">
            <label
              htmlFor="stock-search"
              className="block text-small font-semibold text-ink"
            >
              {strings.stock.searchLabel}
            </label>
            <input
              id="stock-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={strings.stock.searchPlaceholder}
              className="mt-1.5 h-12 w-full rounded-control border border-line bg-card px-3 text-body text-ink"
            />
          </div>
          {query ? (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="mb-0.5 min-h-touch rounded-control border border-line px-3 text-small font-semibold text-muted"
            >
              {strings.stock.clearSearch}
            </button>
          ) : null}
        </div>

        <p className="mt-3 text-small text-muted">
          {lowCount > 0
            ? fmt(strings.stock.itemCountWithLow, {
                count: items.length,
                low: lowCount,
              })
            : fmt(strings.stock.itemCount, { count: items.length })}
        </p>
      </section>

      {items.length === 0 ? (
        <section className="rounded-card border border-line bg-card p-5">
          <h2 className="text-body font-bold text-ink">
            {strings.stock.noItemsTitle}
          </h2>
          <p className="mt-1 max-w-prose text-muted">
            {canWrite
              ? strings.stock.noItemsBody
              : strings.stock.noItemsReadOnly}
          </p>
          {canWrite ? (
            <Link
              href="/stock/new"
              className="mt-4 inline-flex min-h-touch items-center rounded-control bg-primary px-4 text-body font-bold text-white"
            >
              {strings.stock.addItem}
            </Link>
          ) : null}
        </section>
      ) : visible.length === 0 ? (
        <section className="rounded-card border border-line bg-card p-5">
          <h2 className="text-body font-bold text-ink">
            {strings.stock.noMatchesTitle}
          </h2>
          <p className="mt-1 text-muted">{strings.stock.noMatchesBody}</p>
        </section>
      ) : (
        <>
          <section aria-label={strings.stock.title} className="space-y-3 md:hidden">
            {visible.map((item) => (
              <Link
                key={item.id}
                href={`/stock/${item.id}`}
                className="block rounded-card border border-line bg-card p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="break-words text-body font-bold text-ink">
                      {item.name}
                    </p>
                    <p className="mt-1 text-small text-muted">
                      {item.sku ?? strings.stock.detail.noSku}
                    </p>
                  </div>
                  <LowPill item={item} strings={strings} />
                </div>

                <div className="mt-4 flex items-end justify-between gap-3">
                  <div>
                    <p className="text-small font-semibold text-muted">
                      {strings.stock.detail.balanceLabel}
                    </p>
                    <p className="mt-1 text-stat font-bold tabular-nums text-ink">
                      {formatQuantity(item.balance)}
                      <span className="ml-1 text-body font-semibold text-muted">
                        {item.baseUnit}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="mt-3 border-t border-row pt-3">
                  <p className="text-small font-semibold text-muted">
                    {strings.stock.sellingUnitsLabel}
                  </p>
                  <div className="mt-1">
                    <SellingUnits item={item} strings={strings} />
                  </div>
                </div>
              </Link>
            ))}
          </section>

          <section className="hidden rounded-card border border-line bg-card md:block">
            <table className="w-full table-fixed text-table">
              <thead>
                <tr className="border-b border-row text-left text-small text-muted">
                  <th scope="col" className="w-[30%] px-5 py-3 font-semibold">
                    {strings.stock.columns.item}
                  </th>
                  <th scope="col" className="w-[34%] px-5 py-3 font-semibold">
                    {strings.stock.columns.selling}
                  </th>
                  <th
                    scope="col"
                    className="w-[18%] px-5 py-3 text-right font-semibold"
                  >
                    {strings.stock.columns.balance}
                  </th>
                  <th scope="col" className="w-[18%] px-5 py-3 font-semibold">
                    {strings.stock.columns.status}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-row">
                {visible.map((item) => (
                  <tr key={item.id}>
                    <td className="px-5 py-4 align-top">
                      <Link
                        href={`/stock/${item.id}`}
                        className="break-words font-semibold text-primary underline-offset-2 hover:underline"
                      >
                        {item.name}
                      </Link>
                      <p className="mt-1 text-small text-muted">
                        {item.sku ?? strings.stock.detail.noSku}
                      </p>
                    </td>
                    <td className="px-5 py-4 align-top">
                      <SellingUnits item={item} strings={strings} />
                    </td>
                    <td className="px-5 py-4 text-right align-top">
                      <p className="font-bold tabular-nums text-ink">
                        {formatQuantity(item.balance)}
                        <span className="ml-1 text-small font-semibold text-muted">
                          {item.baseUnit}
                        </span>
                      </p>
                      <p className="mt-1 text-small text-muted">
                        {fmt(strings.stock.reorderAt, {
                          quantity: formatQuantity(item.reorderLevel),
                          unit: item.baseUnit,
                        })}
                      </p>
                    </td>
                    <td className="px-5 py-4 align-top">
                      <LowPill item={item} strings={strings} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}

      {!canWrite ? (
        <p className="text-small text-muted">{strings.stock.readOnlyNote}</p>
      ) : null}
    </div>
  );
}
