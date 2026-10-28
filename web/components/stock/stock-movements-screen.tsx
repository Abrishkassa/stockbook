"use client";

import Link from "next/link";
import type {
  DailyMovementTotal,
  ItemListItem,
  StockMovementRow,
} from "@/lib/api/types";
import { formatAddisDateTime } from "@/lib/dates";
import { formatEtb } from "@/lib/money";
import {
  STOCK_MOVEMENT_TYPES,
  movementQuantityLabel,
  movementTypeLabel,
  type MovementFilters,
} from "@/lib/stock-movements";
import { strings } from "@/lib/strings";

type StockMovementsScreenProps = {
  items: ItemListItem[];
  movements: StockMovementRow[];
  dailyTotals: DailyMovementTotal[];
  filters: MovementFilters;
  rangeError: string | null;
  canSeeFinancials: boolean;
  canReceive: boolean;
};

function SupplierCell({ movement }: { movement: StockMovementRow }) {
  return (
    <div className="space-y-0.5 text-small text-muted">
      <p>{movement.supplierName ?? strings.stock.movements.noSupplier}</p>
      <p>{movement.documentRef ?? strings.stock.movements.noReference}</p>
    </div>
  );
}

function InvoiceCell({ movement }: { movement: StockMovementRow }) {
  if (!movement.invoiceNumber && !movement.customerName) {
    return (
      <span className="text-small text-muted">
        {strings.stock.movements.noInvoice}
      </span>
    );
  }
  return (
    <div className="space-y-0.5 text-small text-muted">
      <p className="font-semibold text-ink">
        {movement.invoiceNumber ?? "—"}
      </p>
      <p>{movement.customerName ?? "—"}</p>
    </div>
  );
}

function TotalsTable({ totals }: { totals: DailyMovementTotal[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-table">
        <thead>
          <tr className="border-b border-row text-left text-small text-muted">
            <th className="pb-2 pr-3 font-semibold">
              {strings.stock.movements.totalsColumns.date}
            </th>
            <th className="pb-2 pr-3 text-right font-semibold">
              {strings.stock.movements.totalsColumns.received}
            </th>
            <th className="pb-2 pr-3 text-right font-semibold">
              {strings.stock.movements.totalsColumns.sold}
            </th>
            <th className="pb-2 text-right font-semibold">
              {strings.stock.movements.totalsColumns.adjusted}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-row">
          {totals.map((total) => (
            <tr key={total.date}>
              <td className="py-2 pr-3 font-semibold text-ink">
                {total.date}
              </td>
              <td className="py-2 pr-3 text-right tabular-nums text-ink">
                {total.received}
              </td>
              <td className="py-2 pr-3 text-right tabular-nums text-ink">
                {total.sold}
              </td>
              <td className="py-2 text-right tabular-nums text-ink">
                {total.adjusted}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function StockMovementsScreen({
  items,
  movements,
  dailyTotals,
  filters,
  rangeError,
  canSeeFinancials,
  canReceive,
}: StockMovementsScreenProps) {
  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-small font-semibold text-primary">
            {strings.stock.movements.eyebrow}
          </p>
          <h1 className="mt-1 text-page-title font-bold text-ink">
            {strings.stock.movements.title}
          </h1>
          <p className="mt-2 max-w-prose text-muted">
            {strings.stock.movements.subtitle}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/stock"
            className="inline-flex min-h-touch items-center rounded-control border border-line px-3 text-small font-semibold text-ink"
          >
            {strings.stock.movements.backToStock}
          </Link>
          {canReceive ? (
            <Link
              href="/stock/receive"
              className="inline-flex min-h-touch items-center rounded-control bg-primary px-4 text-small font-bold text-white"
            >
              {strings.stock.receive.title}
            </Link>
          ) : null}
        </div>
      </header>

      <form
        method="get"
        action="/stock/movements"
        className="rounded-card border border-line bg-card p-4 md:p-5"
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-body font-bold text-ink">
            {strings.stock.movements.filtersTitle}
          </h2>
          <Link
            href="/stock/movements"
            className="inline-flex min-h-touch items-center text-small font-semibold text-primary underline"
          >
            {strings.stock.movements.clear}
          </Link>
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div>
            <label
              htmlFor="movement-item"
              className="block text-small font-semibold text-ink"
            >
              {strings.stock.movements.item}
            </label>
            <select
              id="movement-item"
              name="itemId"
              defaultValue={filters.itemId}
              className="mt-1.5 h-12 w-full rounded-control border border-line bg-page px-3 text-body text-ink"
            >
              <option value="">{strings.stock.movements.allItems}</option>
              {items.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="movement-type"
              className="block text-small font-semibold text-ink"
            >
              {strings.stock.movements.type}
            </label>
            <select
              id="movement-type"
              name="type"
              defaultValue={filters.type}
              className="mt-1.5 h-12 w-full rounded-control border border-line bg-page px-3 text-body text-ink"
            >
              <option value="">{strings.stock.movements.allTypes}</option>
              {STOCK_MOVEMENT_TYPES.map((type) => (
                <option key={type} value={type}>
                  {movementTypeLabel(type)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="movement-from"
              className="block text-small font-semibold text-ink"
            >
              {strings.stock.movements.from}
            </label>
            <input
              id="movement-from"
              name="from"
              type="date"
              defaultValue={filters.from}
              className="mt-1.5 h-12 w-full rounded-control border border-line bg-page px-3 text-body text-ink"
            />
          </div>

          <div>
            <label
              htmlFor="movement-to"
              className="block text-small font-semibold text-ink"
            >
              {strings.stock.movements.to}
            </label>
            <input
              id="movement-to"
              name="to"
              type="date"
              defaultValue={filters.to}
              className="mt-1.5 h-12 w-full rounded-control border border-line bg-page px-3 text-body text-ink"
            />
          </div>
        </div>

        {rangeError ? (
          <p className="mt-3 text-small text-danger" role="alert">
            {rangeError}
          </p>
        ) : null}

        <button
          type="submit"
          className="mt-4 min-h-touch rounded-control bg-primary px-4 text-body font-bold text-white"
        >
          {strings.stock.movements.apply}
        </button>
      </form>

      {rangeError ? null : movements.length === 0 ? (
        <div className="rounded-card border border-line bg-card p-5 md:p-6">
          <h2 className="text-body font-bold text-ink">
            {strings.stock.movements.emptyTitle}
          </h2>
          <p className="mt-1 text-muted">
            {strings.stock.movements.emptyBody}
          </p>
        </div>
      ) : (
        <>
          <section className="rounded-card border border-line bg-card p-4 md:p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-body font-bold text-ink">
                {strings.stock.movements.totalsTitle}
              </h2>
              <p className="text-small text-muted">
                {strings.stock.movements.totalsHint}
              </p>
            </div>
            <div className="mt-3">
              <TotalsTable totals={dailyTotals} />
            </div>
          </section>

          <section className="rounded-card border border-line bg-card p-4 md:p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-body font-bold text-ink">
                {strings.stock.movements.title}
              </h2>
              <p className="text-small font-semibold text-muted">
                {strings.stock.movements.count(movements.length)}
              </p>
            </div>

            <div className="mt-3 hidden overflow-x-auto md:block">
              <table className="w-full text-table">
                <thead>
                  <tr className="border-b border-row text-left text-small text-muted">
                    <th className="pb-2 pr-3 font-semibold">
                      {strings.stock.movements.columns.date}
                    </th>
                    <th className="pb-2 pr-3 font-semibold">
                      {strings.stock.movements.columns.item}
                    </th>
                    <th className="pb-2 pr-3 font-semibold">
                      {strings.stock.movements.columns.type}
                    </th>
                    <th className="pb-2 pr-3 text-right font-semibold">
                      {strings.stock.movements.columns.quantity}
                    </th>
                    <th className="pb-2 pr-3 font-semibold">
                      {strings.stock.movements.columns.supplier}
                    </th>
                    {canSeeFinancials ? (
                      <>
                        <th className="pb-2 pr-3 text-right font-semibold">
                          {strings.stock.movements.columns.cost}
                        </th>
                        <th className="pb-2 pr-3 font-semibold">
                          {strings.stock.movements.columns.invoice}
                        </th>
                      </>
                    ) : null}
                    <th className="pb-2 font-semibold">
                      {strings.stock.movements.columns.reason}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-row">
                  {movements.map((movement) => (
                    <tr key={movement.id}>
                      <td className="py-3 pr-3 align-top text-small text-muted">
                        {formatAddisDateTime(movement.occurredAt)}
                      </td>
                      <td className="py-3 pr-3 align-top font-semibold text-ink">
                        {movement.itemName ?? "—"}
                      </td>
                      <td className="py-3 pr-3 align-top text-small text-muted">
                        {movementTypeLabel(movement.type)}
                      </td>
                      <td className="py-3 pr-3 text-right align-top font-semibold tabular-nums text-ink">
                        {movementQuantityLabel(
                          movement.quantity,
                          movement.unit,
                        )}
                      </td>
                      <td className="py-3 pr-3 align-top">
                        <SupplierCell movement={movement} />
                      </td>
                      {canSeeFinancials ? (
                        <>
                          <td className="py-3 pr-3 text-right align-top text-small tabular-nums text-ink">
                            {movement.unitCost === null ||
                            movement.unitCost === undefined
                              ? strings.stock.movements.noCost
                              : formatEtb(movement.unitCost)}
                          </td>
                          <td className="py-3 pr-3 align-top">
                            <InvoiceCell movement={movement} />
                          </td>
                        </>
                      ) : null}
                      <td className="py-3 align-top text-small text-muted">
                        {movement.reason ?? strings.stock.movements.noReason}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ul className="mt-3 divide-y divide-row md:hidden">
              {movements.map((movement) => (
                <li key={movement.id} className="py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-ink">
                        {movement.itemName ?? "—"}
                      </p>
                      <p className="mt-1 text-small text-muted">
                        {formatAddisDateTime(movement.occurredAt)} ·{" "}
                        {movementTypeLabel(movement.type)}
                      </p>
                      <p className="mt-1 text-small text-muted">
                        {movement.supplierName ??
                          strings.stock.movements.noSupplier}{" "}
                        ·{" "}
                        {movement.documentRef ??
                          strings.stock.movements.noReference}
                      </p>
                      {canSeeFinancials ? (
                        <p className="mt-1 text-small text-muted">
                          {strings.stock.movements.columns.cost}:{" "}
                          {movement.unitCost === null ||
                          movement.unitCost === undefined
                            ? strings.stock.movements.noCost
                            : formatEtb(movement.unitCost)}
                        </p>
                      ) : null}
                      {canSeeFinancials &&
                      (movement.invoiceNumber ||
                        movement.customerName) ? (
                        <p className="mt-1 text-small text-muted">
                          {movement.invoiceNumber ?? "—"} ·{" "}
                          {movement.customerName ?? "—"}
                        </p>
                      ) : null}
                      {movement.reason ? (
                        <p className="mt-1 text-small text-muted">
                          {movement.reason}
                        </p>
                      ) : null}
                    </div>
                    <p className="shrink-0 font-semibold tabular-nums text-ink">
                      {movementQuantityLabel(
                        movement.quantity,
                        movement.unit,
                      )}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
