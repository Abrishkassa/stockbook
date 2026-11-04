"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { StatusPill } from "@/components/status-pill";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { PageHeader } from "@/components/ui/page-header";
import type { ItemListItem } from "@/lib/api/types";
import { formatQuantity } from "@/lib/quantity";
import { filterItems, sellingUnitText } from "@/lib/stock";
import { strings } from "@/lib/strings";

type StockListProps = {
  items: ItemListItem[];
  canWrite: boolean;
};

function sellingText(item: ItemListItem): string {
  if (item.sellingUnits.length === 0) return strings.stock.noSellingUnits;
  return item.sellingUnits
    .map((unit) => sellingUnitText(item, unit))
    .join(" · ");
}

function Status({ item }: { item: ItemListItem }) {
  if (item.isLow) {
    return (
      <StatusPill tone="warning">
        {strings.stock.lowPill(formatQuantity(item.balance), item.baseUnit)}
      </StatusPill>
    );
  }

  return <StatusPill tone="success">{strings.stock.inStockPill}</StatusPill>;
}

const columns: DataTableColumn<ItemListItem>[] = [
  {
    key: "item",
    header: strings.stock.columns.item,
    cell: (item) => (
      <span className="flex min-w-0 items-center gap-2">
        <Link
          href={`/stock/${item.id}`}
          className="truncate font-semibold text-primary underline-offset-2 hover:underline"
          title={item.name}
        >
          {item.name}
        </Link>
        <span className="shrink-0 text-small text-muted">
          {item.sku ?? strings.stock.detail.noSku}
        </span>
      </span>
    ),
    className: "max-w-[22rem]",
    title: (item) => item.name,
  },
  {
    key: "selling",
    header: strings.stock.columns.selling,
    cell: (item) => (
      <span className="block truncate text-muted" title={sellingText(item)}>
        {sellingText(item)}
      </span>
    ),
    className: "max-w-[20rem] text-small",
    title: sellingText,
  },
  {
    key: "balance",
    header: strings.stock.columns.balance,
    numeric: true,
    cell: (item) => (
      <span className="font-bold text-ink">
        {formatQuantity(item.balance)}
        <span className="ml-1 text-small font-semibold text-muted">
          {item.baseUnit}
        </span>
      </span>
    ),
  },
  {
    key: "status",
    header: strings.stock.columns.status,
    cell: (item) => <Status item={item} />,
  },
  {
    key: "action",
    header: <span className="sr-only">{strings.stock.viewItem}</span>,
    cell: (item) => (
      <Link
        href={`/stock/${item.id}`}
        aria-label={`${strings.stock.viewItem}: ${item.name}`}
        className="inline-flex min-h-remove items-center rounded-action border border-line px-2 text-small font-semibold text-primary hover:bg-page"
      >
        {strings.stock.viewItem}
      </Link>
    ),
    headerClassName: "w-24",
    className: "text-right",
  },
];

export function StockList({ items, canWrite }: StockListProps) {
  const [query, setQuery] = useState("");
  const sorted = useMemo(
    () =>
      [...items].sort((a, b) => {
        if (a.isLow !== b.isLow) return a.isLow ? -1 : 1;
        return a.name.localeCompare(b.name);
      }),
    [items],
  );
  const visible = useMemo(() => filterItems(sorted, query), [query, sorted]);
  const lowCount = items.filter((item) => item.isLow).length;

  return (
    <div className="space-y-3">
      <PageHeader
        title={strings.stock.title}
        hint={strings.stock.subtitle}
        actions={
          canWrite ? (
            <>
              <Link
                href="/stock/receive"
                className="inline-flex min-h-save items-center rounded-control border border-primary/30 bg-primary-tint px-3 text-small font-bold text-primary"
              >
                {strings.stock.receiveStock}
              </Link>
              <Link
                href="/stock/new"
                className="inline-flex min-h-save items-center rounded-control bg-primary px-3 text-small font-bold text-white"
              >
                {strings.stock.addItem}
              </Link>
            </>
          ) : null
        }
      />

      <section
        aria-label={strings.stock.searchLabel}
        className="flex min-h-filter-strip items-center gap-2 rounded-card border border-line bg-card px-3"
      >
        <label htmlFor="stock-search" className="sr-only">
          {strings.stock.searchLabel}
        </label>
        <input
          id="stock-search"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={strings.stock.searchPlaceholder}
          className="min-h-control min-w-0 flex-1 rounded-rail border border-field bg-card px-2.5 text-body text-ink xl:text-small"
        />
        {query ? (
          <button
            type="button"
            onClick={() => setQuery("")}
            className="inline-flex min-h-control shrink-0 items-center rounded-control border border-line px-2 text-small font-semibold text-muted"
          >
            {strings.stock.clearSearch}
          </button>
        ) : null}
        <p className="shrink-0 whitespace-nowrap text-small text-muted">
          {strings.stock.itemCount(items.length)}
          {lowCount > 0 ? ` · ${strings.stock.lowCount(lowCount)}` : ""}
        </p>
      </section>

      {items.length === 0 ? (
        <section className="rounded-card border border-line bg-card p-3">
          <h2 className="text-card-title font-bold text-ink">
            {strings.stock.noItemsTitle}
          </h2>
          <p className="mt-1 max-w-prose text-small text-muted">
            {canWrite
              ? strings.stock.noItemsBody
              : strings.stock.noItemsReadOnly}
          </p>
          {canWrite ? (
            <Link
              href="/stock/new"
              className="mt-2 inline-flex min-h-save items-center rounded-control bg-primary px-3 text-small font-bold text-white"
            >
              {strings.stock.addItem}
            </Link>
          ) : null}
        </section>
      ) : visible.length === 0 ? (
        <section className="rounded-card border border-line bg-card p-3">
          <h2 className="text-card-title font-bold text-ink">
            {strings.stock.noMatchesTitle}
          </h2>
          <p className="mt-1 text-small text-muted">
            {strings.stock.noMatchesBody}
          </p>
        </section>
      ) : (
        <DataTable
          label={strings.stock.title}
          columns={columns}
          rows={visible}
          rowKey={(item) => item.id}
          resetKey={query}
          mobileRow={(item) => (
            <Link
              href={`/stock/${item.id}`}
              className="flex min-w-0 items-center justify-between gap-3 px-3 py-2"
            >
              <div className="min-w-0">
                <p className="truncate text-small font-bold text-ink">
                  {item.name}
                </p>
                <p className="truncate text-small text-muted">
                  {item.sku ?? strings.stock.detail.noSku} ·{" "}
                  {formatQuantity(item.balance)} {item.baseUnit}
                </p>
              </div>
              <Status item={item} />
            </Link>
          )}
        />
      )}

      {!canWrite ? (
        <p className="text-small text-muted">{strings.stock.readOnlyNote}</p>
      ) : null}
    </div>
  );
}
