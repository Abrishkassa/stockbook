import Link from "next/link";
import { StatusPill } from "@/components/status-pill";
import type {
  CustomerSummary,
  DailySummary,
  InvoiceListItem,
} from "@/lib/api/types";
import { addisToday, formatAddisDate } from "@/lib/dates";
import { formatEtb, sumEtbFor } from "@/lib/money";
import { paymentMethodLabel } from "@/lib/payment-methods";
import { formatQuantity } from "@/lib/quantity";
import { fmt } from "@/lib/i18n";
import { getRequestI18n } from "@/lib/i18n/server";
import type { DayStrip } from "@/lib/today";
import { LastSevenDays } from "./last-seven-days";
import { MoneyTile } from "./money-tile";

type TodayScreenProps = {
  businessName: string;
  date: string;
  summary: DailySummary | null;
  days: DayStrip[];
  topDebtors: CustomerSummary[];
  lastSale: InvoiceListItem | null;
  recentInvoices: InvoiceListItem[];
  canSell: boolean;
};

export async function TodayScreen({
  businessName,
  date,
  summary,
  days,
  topDebtors,
  lastSale,
  recentInvoices,
  canSell,
}: TodayScreenProps) {
  const { strings, locale } = await getRequestI18n();
  const hasActivity = summary
    ? summary.totalSales !== 0 || summary.collections !== 0
    : true;
  const lowStock = summary?.lowStock ?? [];
  const lastSaleDate = lastSale
    ? addisToday(new Date(lastSale.issuedAt))
    : null;

  return (
    <div className="space-y-5">
      <header>
        <p className="text-small font-semibold text-muted">
          {fmt(strings.today.header, {
            businessName,
            date: formatAddisDate(date, locale),
          })}
        </p>
        <h1 className="mt-1 text-page-title font-bold text-ink">
          {strings.today.title}
        </h1>
      </header>

      <div className="grid grid-cols-2 gap-3 xl:flex">
        <div className="col-span-2 xl:flex-[1.7]">
          <MoneyTile
            label={strings.today.owed}
            value={summary?.totalOwed ?? null}
            tone="dangerTint"
            emphasis="hero"
          />
        </div>
        {summary && summary.overdue > 0 ? (
          <div className="col-span-2 xl:flex-1">
            <MoneyTile
              label={strings.today.overdueLabel}
              value={summary.overdue}
              tone="danger"
            />
          </div>
        ) : null}
        <div className="xl:flex-1">
          <MoneyTile
            label={strings.today.salesToday}
            value={summary?.totalSales ?? null}
          />
        </div>
        <div className="xl:flex-1">
          <MoneyTile
            label={strings.today.collectedToday}
            value={summary?.collections ?? null}
          />
        </div>
      </div>

      {summary && summary.collectionsByMethod?.length > 0 ? (
        <section className="rounded-card border border-line bg-card p-4 md:p-5">
          <h2 className="text-small font-bold text-ink">
            {strings.today.collectedByMethod}
          </h2>
          <ul className="mt-2 grid gap-2 text-small sm:grid-cols-2 xl:grid-cols-4">
            {summary.collectionsByMethod.map((row) => (
              <li
                key={row.method}
                className="flex justify-between gap-2 rounded-control bg-page px-3 py-2"
              >
                <span className="text-muted">
                  {paymentMethodLabel(row.method)}
                </span>
                <span className="font-semibold tabular-nums text-ink">
                  {formatEtb(row.amount, locale)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : summary && summary.collections === 0 ? (
        <p className="text-small text-muted">
          {strings.today.noCollectedByMethod}
        </p>
      ) : null}

      {summary && (summary.voids > 0 || summary.paymentVoids > 0) ? (
        <p className="text-small text-muted">
          {fmt(strings.today.voids, {
            voids: sumEtbFor(locale, summary.voids, summary.paymentVoids),
            netSales: formatEtb(summary.netSales, locale),
          })}
        </p>
      ) : null}

      {summary && summary.customerCredit > 0 ? (
        <p className="text-small text-muted">
          {fmt(strings.today.customerCredit, {
            amount: formatEtb(summary.customerCredit, locale),
          })}
        </p>
      ) : null}

      {summary && !hasActivity ? (
        <div className="rounded-card border border-dashed border-line bg-card p-4 md:p-5">
          <p className="text-body font-semibold text-ink">
            {strings.today.noActivity}
          </p>
          {canSell ? (
            <Link
              href="/sale"
              className="mt-3 inline-flex min-h-touch items-center rounded-control bg-primary px-4 text-body font-bold text-white"
            >
              {strings.today.startSale}
            </Link>
          ) : (
            <p className="mt-1 text-small text-muted">
              {strings.today.checkBack}
            </p>
          )}
        </div>
      ) : null}

      <LastSevenDays days={days} lastSaleDate={lastSaleDate} />

      <div className="grid gap-4 xl:grid-cols-2">
        <section
          aria-labelledby="debtors-heading"
          className="rounded-card border border-line bg-card p-4 md:p-5"
        >
          <h2 id="debtors-heading" className="text-body font-bold text-ink">
            {strings.today.whoOwesMost}
          </h2>

          {topDebtors.length === 0 ? (
            <p className="mt-3 text-small text-muted">
              {strings.today.noDebtors}
            </p>
          ) : (
            <table className="mt-3 w-full table-fixed text-table">
              <thead>
                <tr className="border-b border-row text-left text-small text-muted">
                  <th scope="col" className="w-[62%] pb-2 pr-3 font-semibold">
                    {strings.today.customer}
                  </th>
                  <th
                    scope="col"
                    className="w-[38%] pb-2 text-right font-semibold"
                  >
                    {strings.today.owedAmount}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-row">
                {topDebtors.map((customer) => (
                  <tr key={customer.id}>
                    <td className="py-3 pr-3 align-top">
                      <p className="break-words font-semibold text-ink">
                        {customer.name}
                      </p>
                      <div className="mt-1">
                        <StatusPill
                          tone={customer.overdue > 0 ? "danger" : "success"}
                        >
                          {customer.overdue > 0
                            ? fmt(strings.today.debtorOverdue, {
                                amount: formatEtb(customer.overdue, locale),
                              })
                            : strings.today.onTime}
                        </StatusPill>
                      </div>
                    </td>
                    <td className="py-3 text-right align-top font-bold tabular-nums text-ink">
                      {formatEtb(customer.balanceOwed, locale)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section
          aria-labelledby="low-stock-heading"
          className="rounded-card border border-line bg-card p-4 md:p-5"
        >
          <h2 id="low-stock-heading" className="text-body font-bold text-ink">
            {strings.today.runningLow}
          </h2>

          {!summary ? (
            <p className="mt-3 text-small text-muted">
              {strings.today.stockUnavailable}
            </p>
          ) : lowStock.length === 0 ? (
            <p className="mt-3 text-small text-muted">
              {strings.today.noLowStock}
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-row">
              {lowStock.map((item) => (
                <li
                  key={item.itemId}
                  className="flex items-start justify-between gap-3 py-3"
                >
                  <div className="min-w-0">
                    <p className="break-words font-semibold text-ink">
                      {item.name}
                    </p>
                    <p className="mt-1 text-small text-muted">
                      {fmt(strings.today.reorderAt, {
                        quantity: formatQuantity(item.reorderLevel),
                        unit: item.baseUnit,
                      })}
                    </p>
                  </div>
                  <StatusPill tone="warning">
                    {fmt(strings.today.lowPill, {
                      quantity: formatQuantity(item.balance),
                      unit: item.baseUnit,
                    })}
                  </StatusPill>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section
        aria-labelledby="recent-activity-heading"
        className="rounded-card border border-line bg-card p-4 md:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="recent-activity-heading"
            className="text-body font-bold text-ink"
          >
            {strings.today.recentActivity}
          </h2>
          <p className="text-small text-muted">{strings.today.lastFiveInvoices}</p>
        </div>

        {recentInvoices.length === 0 ? (
          <p className="mt-3 text-small text-muted">
            {strings.today.noRecentInvoices}
          </p>
        ) : (
          <table className="mt-3 w-full table-fixed text-table">
            <thead>
              <tr className="border-b border-row text-left text-small text-muted">
                <th scope="col" className="w-[65%] pb-2 pr-3 font-semibold">
                  {strings.today.invoice}
                </th>
                <th scope="col" className="w-[35%] pb-2 text-right font-semibold">
                  {strings.today.total}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-row">
              {recentInvoices.map((invoice) => (
                <tr key={invoice.id}>
                  <td className="py-3 pr-3 align-top">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-ink">{invoice.number}</p>
                      <StatusPill
                        tone={invoice.voided ? "neutral" : "success"}
                      >
                        {invoice.voided
                          ? strings.today.voided
                          : strings.today.recorded}
                      </StatusPill>
                    </div>
                    <p className="mt-1 text-small text-muted">
                      {invoice.customerName ?? strings.today.cashSale} ·{" "}
                      {formatAddisDate(
                        addisToday(new Date(invoice.issuedAt)),
                        locale,
                      )} ·{" "}
                      {invoice.type}
                    </p>
                  </td>
                  <td
                    className={`py-3 text-right align-top font-bold tabular-nums ${
                      invoice.voided ? "text-muted" : "text-ink"
                    }`}
                  >
                    {formatEtb(invoice.total, locale)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
