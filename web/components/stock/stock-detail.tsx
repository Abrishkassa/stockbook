import Link from "next/link";
import { StatusPill } from "@/components/status-pill";
import type { BinCardEntry, ItemListItem } from "@/lib/api/types";
import { addisToday, formatAddisDate } from "@/lib/dates";
import { formatQuantity } from "@/lib/quantity";
import {
  binCardTypeLabel,
  formatStockChange,
  sellingUnitText,
} from "@/lib/stock";
import { fmt } from "@/lib/i18n";
import { getRequestI18n } from "@/lib/i18n/server";
import type { Locale, Strings } from "@/lib/i18n/types";

type StockDetailProps = {
  item: ItemListItem;
  entries: BinCardEntry[];
  canWrite: boolean;
};

function MovementReason({
  entry,
  strings,
}: {
  entry: BinCardEntry;
  strings: Strings;
}) {
  const source = [entry.supplierName, entry.documentRef].filter(Boolean);
  return (
    <div className="space-y-0.5">
      <span className="break-words text-small text-muted">
        {entry.reason ?? strings.stock.detail.noReason}
      </span>
      {source.length > 0 ? (
        <p className="break-words text-small text-muted">
          {entry.supplierName
            ? `${strings.stock.detail.supplier}: ${entry.supplierName}`
            : null}
          {entry.supplierName && entry.documentRef ? " · " : null}
          {entry.documentRef
            ? `${strings.stock.detail.documentRef}: ${entry.documentRef}`
            : null}
        </p>
      ) : null}
    </div>
  );
}

export async function StockDetail({ item, entries, canWrite }: StockDetailProps) {
  const { strings, locale } = await getRequestI18n();
  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link
            href="/stock"
            className="text-small font-semibold text-primary underline-offset-2 hover:underline"
          >
            {strings.stock.backToStock}
          </Link>
          <h1 className="mt-2 break-words text-page-title font-bold text-ink">
            {item.name}
          </h1>
          <p className="mt-1 text-small text-muted">
            {item.sku ?? strings.stock.detail.noSku}
          </p>
        </div>

        {canWrite ? (
          <div className="flex flex-wrap gap-2">
            <Link
              href={`/stock/receive?itemId=${item.id}`}
              className="inline-flex min-h-touch items-center rounded-control bg-primary px-4 text-body font-bold text-white"
            >
              {strings.stock.receiveStock}
            </Link>
            <Link
              href={`/stock/adjust?itemId=${item.id}`}
              className="inline-flex min-h-touch items-center rounded-control border border-primary/30 bg-primary-tint px-4 text-body font-bold text-primary"
            >
              {strings.stock.adjustStock}
            </Link>
            <Link
              href={`/stock/${item.id}/edit`}
              className="inline-flex min-h-touch items-center rounded-control border border-line px-4 text-body font-semibold text-muted"
            >
              {strings.stock.editItem}
            </Link>
          </div>
        ) : null}
      </header>

      <section
        aria-label={strings.stock.detail.balanceLabel}
        className="rounded-card border border-line bg-card p-5 md:p-6"
      >
        <div className="grid gap-5 md:grid-cols-[1.2fr_1fr] md:items-start">
          <div>
            <p className="text-small font-semibold text-muted">
              {strings.stock.detail.balanceLabel}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <p className="text-hero-lg font-bold tabular-nums text-ink">
                {formatQuantity(item.balance)}
                <span className="ml-2 text-body font-semibold text-muted">
                  {item.baseUnit}
                </span>
              </p>
              {item.isLow ? (
                <StatusPill tone="warning">
                  {fmt(strings.stock.lowPill, {
                    quantity: formatQuantity(item.balance),
                    unit: item.baseUnit,
                  })}
                </StatusPill>
              ) : null}
            </div>
            <p className="mt-3 text-small text-muted">
              {fmt(strings.stock.reorderAt, {
                quantity: formatQuantity(item.reorderLevel),
                unit: item.baseUnit,
              })}
            </p>
          </div>

          <dl className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-control bg-page p-3">
              <dt className="text-small font-semibold text-muted">
                {strings.stock.detail.baseLabel}
              </dt>
              <dd className="mt-1 font-semibold text-ink">{item.baseUnit}</dd>
            </div>
            <div className="rounded-control bg-page p-3">
              <dt className="text-small font-semibold text-muted">
                {strings.stock.detail.sellingLabel}
              </dt>
              <dd className="mt-1 space-y-1 text-small text-ink">
                {item.sellingUnits.length === 0 ? (
                  <span>{strings.stock.noSellingUnits}</span>
                ) : (
                  item.sellingUnits.map((unit) => (
                    <p key={unit.unitName}>
                      {sellingUnitText(item, unit, strings)}
                    </p>
                  ))
                )}
              </dd>
            </div>
          </dl>
        </div>
      </section>

      <section
        aria-labelledby="bin-card-heading"
        className="rounded-card border border-line bg-card"
      >
        <div className="flex flex-wrap items-start justify-between gap-2 p-4 md:p-5">
          <div>
            <h2 id="bin-card-heading" className="text-body font-bold text-ink">
              {strings.stock.detail.binCard}
            </h2>
            <p className="mt-1 text-small text-muted">
              {strings.stock.detail.binCardHint}
            </p>
          </div>
          <p className="text-small font-semibold text-muted">
            {fmt(strings.stock.detail.movementCount, {
              count: entries.length,
            })}
          </p>
        </div>

        {entries.length === 0 ? (
          <p className="border-t border-row p-4 text-small text-muted md:p-5">
            {strings.stock.detail.emptyBinCard}
          </p>
        ) : (
          <>
            <ul className="divide-y divide-row border-t border-row md:hidden">
              {entries.map((entry, index) => (
                <li key={`${entry.date}-${index}`} className="space-y-2 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold text-ink">
                        {binCardTypeLabel(entry.type, entry.change, strings)}
                      </p>
                      <p className="mt-1 text-small text-muted">
                        {formatAddisDate(
                          addisToday(new Date(entry.date)),
                          locale,
                        )}
                      </p>
                    </div>
                    <p className="font-bold tabular-nums text-ink">
                      {formatStockChange(entry.change)}{" "}
                      <span className="text-small font-semibold text-muted">
                        {item.baseUnit}
                      </span>
                    </p>
                  </div>
                  <div className="flex items-start justify-between gap-3 text-small text-muted">
                    <span>
                      {strings.stock.detail.running}:{" "}
                      {formatQuantity(entry.runningBalance)} {item.baseUnit}
                    </span>
                  </div>
                  <MovementReason entry={entry} strings={strings} />
                </li>
              ))}
            </ul>

            <div className="hidden md:block">
              <table className="w-full table-fixed text-table">
                <thead>
                  <tr className="border-t border-row text-left text-small text-muted">
                    <th scope="col" className="w-[16%] px-5 py-3 font-semibold">
                      {strings.stock.detail.date}
                    </th>
                    <th scope="col" className="w-[23%] px-5 py-3 font-semibold">
                      {strings.stock.detail.type}
                    </th>
                    <th
                      scope="col"
                      className="w-[15%] px-5 py-3 text-right font-semibold"
                    >
                      {strings.stock.detail.change}
                    </th>
                    <th
                      scope="col"
                      className="w-[18%] px-5 py-3 text-right font-semibold"
                    >
                      {strings.stock.detail.running}
                    </th>
                    <th scope="col" className="w-[28%] px-5 py-3 font-semibold">
                      {strings.stock.detail.reason}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-row">
                  {entries.map((entry, index) => (
                    <tr key={`${entry.date}-${index}`}>
                      <td className="px-5 py-3 align-top text-muted">
                        {formatAddisDate(
                          addisToday(new Date(entry.date)),
                          locale,
                        )}
                      </td>
                      <td className="px-5 py-3 align-top font-semibold text-ink">
                        {binCardTypeLabel(entry.type, entry.change, strings)}
                      </td>
                      <td className="px-5 py-3 text-right align-top font-semibold tabular-nums text-ink">
                        {formatStockChange(entry.change)}
                      </td>
                      <td className="px-5 py-3 text-right align-top tabular-nums text-ink">
                        {formatQuantity(entry.runningBalance)}
                      </td>
                      <td className="px-5 py-3 align-top">
                        <MovementReason entry={entry} strings={strings} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {!canWrite ? (
        <p className="text-small text-muted">{strings.stock.readOnlyNote}</p>
      ) : null}
    </div>
  );
}
