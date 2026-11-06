"use client";

import Link from "next/link";
import { StatusPill } from "@/components/status-pill";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { PageHeader } from "@/components/ui/page-header";
import type { BinCardEntry, ItemListItem } from "@/lib/api/types";
import { addisToday, formatAddisDate } from "@/lib/dates";
import { formatQuantity } from "@/lib/quantity";
import {
  binCardTypeLabel,
  formatStockChange,
  sellingUnitText,
} from "@/lib/stock";
import { strings } from "@/lib/strings";

type StockDetailProps = {
  item: ItemListItem;
  entries: BinCardEntry[];
  canWrite: boolean;
};

function movementDetail(entry: BinCardEntry): string {
  return [entry.reason, entry.supplierName, entry.documentRef]
    .filter(Boolean)
    .join(" · ");
}

const columns: DataTableColumn<BinCardEntry>[] = [
  {
    key: "date",
    header: strings.stock.detail.date,
    cell: (entry) => formatAddisDate(addisToday(new Date(entry.date))),
    className: "text-muted",
  },
  {
    key: "type",
    header: strings.stock.detail.type,
    cell: (entry) => (
      <span className="font-semibold text-ink">
        {binCardTypeLabel(entry.type, entry.change)}
      </span>
    ),
  },
  {
    key: "change",
    header: strings.stock.detail.change,
    numeric: true,
    cell: (entry) => (
      <span className="font-semibold text-ink">
        {formatStockChange(entry.change)}
      </span>
    ),
  },
  {
    key: "running",
    header: strings.stock.detail.running,
    numeric: true,
    cell: (entry) => formatQuantity(entry.runningBalance),
  },
  {
    key: "reason",
    header: strings.stock.detail.reason,
    cell: (entry) => (
      <span className="block max-w-[24rem] truncate text-small text-muted">
        {movementDetail(entry) || strings.stock.detail.noReason}
      </span>
    ),
    title: (entry) => movementDetail(entry) || strings.stock.detail.noReason,
  },
];

export function StockDetail({ item, entries, canWrite }: StockDetailProps) {
  return (
    <div className="space-y-3">
      <PageHeader
        title={item.name}
        hint={
          <span className="inline-flex min-w-0 items-center gap-1">
            <Link
              href="/stock"
              className="shrink-0 font-semibold text-primary underline-offset-2 hover:underline"
            >
              {strings.stock.backToStock}
            </Link>
            <span aria-hidden="true">·</span>
            <span className="truncate">
              {item.sku ?? strings.stock.detail.noSku}
            </span>
          </span>
        }
        actions={
          canWrite ? (
            <>
              <Link
                href={`/stock/receive?itemId=${item.id}`}
                className="inline-flex min-h-save items-center rounded-control bg-primary px-3 text-small font-bold text-white"
              >
                {strings.stock.receiveStock}
              </Link>
              <Link
                href={`/stock/${item.id}/edit`}
                className="inline-flex min-h-save items-center rounded-control border border-line px-3 text-small font-semibold text-muted"
              >
                {strings.stock.editItem}
              </Link>
            </>
          ) : null
        }
      />

      <section
        aria-label={strings.stock.detail.balanceLabel}
        className="rounded-card border border-line bg-card p-3"
      >
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="min-w-0 flex-1">
            <p className="text-small font-semibold text-muted">
              {strings.stock.detail.balanceLabel}
            </p>
            <div className="mt-0.5 flex flex-wrap items-center gap-2">
              <p className="text-hero-lg font-bold tabular-nums text-ink">
                {formatQuantity(item.balance)}
                <span className="ml-2 text-small font-semibold text-muted">
                  {item.baseUnit}
                </span>
              </p>
              {item.isLow ? (
                <StatusPill tone="warning">
                  {strings.stock.lowPill(
                    formatQuantity(item.balance),
                    item.baseUnit,
                  )}
                </StatusPill>
              ) : (
                <StatusPill tone="success">
                  {strings.stock.inStockPill}
                </StatusPill>
              )}
            </div>
            <p className="text-small text-muted">
              {strings.stock.reorderAt(
                formatQuantity(item.reorderLevel),
                item.baseUnit,
              )}
            </p>
          </div>

          <dl className="flex flex-wrap gap-2">
            <div className="rounded-control bg-page px-3 py-1.5">
              <dt className="text-small font-semibold text-muted">
                {strings.stock.detail.baseLabel}
              </dt>
              <dd className="text-small font-semibold text-ink">
                {item.baseUnit}
              </dd>
            </div>
            <div className="rounded-control bg-page px-3 py-1.5">
              <dt className="text-small font-semibold text-muted">
                {strings.stock.detail.sellingLabel}
              </dt>
              <dd className="truncate text-small text-ink">
                {item.sellingUnits.length === 0
                  ? strings.stock.noSellingUnits
                  : item.sellingUnits
                      .map((unit) => sellingUnitText(item, unit))
                      .join(" · ")}
              </dd>
            </div>
            {canWrite ? (
              <Link
                href={`/stock/adjust?itemId=${item.id}`}
                className="inline-flex min-h-control items-center rounded-control border border-primary/30 bg-primary-tint px-3 text-small font-bold text-primary"
              >
                {strings.stock.adjustStock}
              </Link>
            ) : null}
          </dl>
        </div>
      </section>

      <section
        aria-labelledby="bin-card-heading"
        className="rounded-card border border-line bg-card"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 p-3">
          <div>
            <h2
              id="bin-card-heading"
              className="text-card-title font-bold text-ink"
            >
              {strings.stock.detail.binCard}
            </h2>
            <p className="text-small text-muted">
              {strings.stock.detail.binCardHint}
            </p>
          </div>
          <p className="text-small font-semibold text-muted">
            {strings.stock.detail.movementCount(entries.length)}
          </p>
        </div>

        <DataTable
          label={strings.stock.detail.binCard}
          columns={columns}
          rows={entries}
          rowKey={(entry, index) => `${entry.date}-${index}`}
          bare
          className="border-t border-row"
          empty={strings.stock.detail.emptyBinCard}
          mobileRow={(entry) => (
            <div className="space-y-1 px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-small font-semibold text-ink">
                  {binCardTypeLabel(entry.type, entry.change)}
                </p>
                <p className="text-small font-bold tabular-nums text-ink">
                  {formatStockChange(entry.change)}
                </p>
              </div>
              <div className="flex items-center justify-between gap-2 text-small text-muted">
                <span>{formatAddisDate(addisToday(new Date(entry.date)))}</span>
                <span className="tabular-nums">
                  {formatQuantity(entry.runningBalance)} {item.baseUnit}
                </span>
              </div>
              <p className="truncate text-small text-muted">
                {movementDetail(entry) || strings.stock.detail.noReason}
              </p>
            </div>
          )}
        />
      </section>

      {!canWrite ? (
        <p className="text-small text-muted">{strings.stock.readOnlyNote}</p>
      ) : null}
    </div>
  );
}
