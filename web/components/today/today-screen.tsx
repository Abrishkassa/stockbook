import Link from "next/link";
import { StatusPill } from "@/components/status-pill";
import { PageHeader } from "@/components/ui/page-header";
import type {
  CustomerSummary,
  DailySummary,
  InvoiceListItem,
} from "@/lib/api/types";
import { addisToday, formatAddisDate } from "@/lib/dates";
import { formatEtb, sumEtb } from "@/lib/money";
import { paymentMethodLabel } from "@/lib/payment-methods";
import { formatQuantity } from "@/lib/quantity";
import { strings } from "@/lib/strings";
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

export function TodayScreen({
  businessName,
  date,
  summary,
  days,
  topDebtors,
  lastSale,
  recentInvoices,
  canSell,
}: TodayScreenProps) {
  const hasActivity = summary
    ? summary.totalSales !== 0 || summary.collections !== 0
    : true;
  const lowStock = summary?.lowStock ?? [];
  const lastSaleDate = lastSale
    ? addisToday(new Date(lastSale.issuedAt))
    : null;

  return (
    <div className="space-y-3">
      <PageHeader
        title={strings.today.title}
        hint={strings.today.header(businessName, formatAddisDate(date))}
        actions={
          canSell ? (
            <Link
              href="/sale"
              className="inline-flex min-h-save items-center rounded-control bg-primary px-3 text-small font-bold text-white"
            >
              {strings.today.startSale}
            </Link>
          ) : null
        }
      />

      <div className="grid grid-cols-2 gap-2 xl:flex">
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

      {summary && !hasActivity ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-dashed border-line bg-card px-3 py-2">
          <p className="text-small font-semibold text-ink">
            {strings.today.noActivity}
          </p>
          {canSell ? (
            <Link
              href="/sale"
              className="inline-flex min-h-control items-center rounded-control bg-primary px-3 text-small font-bold text-white"
            >
              {strings.today.startSale}
            </Link>
          ) : (
            <p className="text-small text-muted">{strings.today.checkBack}</p>
          )}
        </div>
      ) : null}

      <LastSevenDays days={days} lastSaleDate={lastSaleDate} />

      <div className="grid gap-3 xl:grid-cols-2">
        <section
          aria-labelledby="debtors-heading"
          className="rounded-card border border-line bg-card p-3"
        >
          <h2 id="debtors-heading" className="text-card-title font-bold text-ink">
            {strings.today.whoOwesMost}
          </h2>

          {topDebtors.length === 0 ? (
            <p className="mt-2 text-small text-muted">
              {strings.today.noDebtors}
            </p>
          ) : (
            <table className="mt-2 w-full table-fixed text-table">
              <thead>
                <tr className="h-table-head border-b border-row text-left text-small text-muted">
                  <th scope="col" className="w-[62%] pr-3 font-semibold">
                    {strings.today.customer}
                  </th>
                  <th
                    scope="col"
                    className="w-[38%] text-right font-semibold"
                  >
                    {strings.today.owedAmount}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-row">
                {topDebtors.map((customer) => (
                  <tr key={customer.id} className="h-table-row">
                    <td className="pr-3 align-middle">
                      <div className="flex min-w-0 items-center gap-2">
                        <p
                          className="truncate font-semibold text-ink"
                          title={customer.name}
                        >
                          {customer.name}
                        </p>
                        <StatusPill
                          tone={customer.overdue > 0 ? "danger" : "success"}
                        >
                          {customer.overdue > 0
                            ? strings.today.debtorOverdue(
                                formatEtb(customer.overdue),
                              )
                            : strings.today.onTime}
                        </StatusPill>
                      </div>
                    </td>
                    <td className="text-right font-bold tabular-nums text-ink">
                      {formatEtb(customer.balanceOwed)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section
          aria-labelledby="low-stock-heading"
          className="rounded-card border border-line bg-card p-3"
        >
          <h2 id="low-stock-heading" className="text-card-title font-bold text-ink">
            {strings.today.runningLow}
          </h2>

          {!summary ? (
            <p className="mt-2 text-small text-muted">
              {strings.today.stockUnavailable}
            </p>
          ) : lowStock.length === 0 ? (
            <p className="mt-2 text-small text-muted">
              {strings.today.noLowStock}
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-row">
              {lowStock.map((item) => (
                <li
                  key={item.itemId}
                  className="flex h-table-row items-center justify-between gap-3"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <p
                      className="truncate font-semibold text-ink"
                      title={item.name}
                    >
                      {item.name}
                    </p>
                    <span className="shrink-0 text-small text-muted">
                      {strings.today.reorderAt(
                        formatQuantity(item.reorderLevel),
                        item.baseUnit,
                      )}
                    </span>
                  </div>
                  <StatusPill tone="warning">
                    {strings.today.lowPill(
                      formatQuantity(item.balance),
                      item.baseUnit,
                    )}
                  </StatusPill>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {summary && summary.collectionsByMethod?.length > 0 ? (
        <section className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-card border border-line bg-card px-3 py-2 text-small">
          <h2 className="font-bold text-ink">
            {strings.today.collectedByMethod}
          </h2>
          <ul className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {summary.collectionsByMethod.map((row) => (
              <li key={row.method} className="flex items-center gap-1">
                <span className="text-muted">
                  {paymentMethodLabel(row.method)}
                </span>
                <span className="font-semibold tabular-nums text-ink">
                  {formatEtb(row.amount)}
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

      {summary && (summary.voids > 0 || summary.paymentVoids > 0 || summary.customerCredit > 0) ? (
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-small text-muted">
          {summary.voids > 0 || summary.paymentVoids > 0 ? (
            <p>
              {strings.today.voids(
                sumEtb(summary.voids, summary.paymentVoids),
                formatEtb(summary.netSales),
              )}
            </p>
          ) : null}
          {summary.customerCredit > 0 ? (
            <p>
              {strings.today.customerCredit(formatEtb(summary.customerCredit))}
            </p>
          ) : null}
        </div>
      ) : null}

      <section
        aria-labelledby="recent-activity-heading"
        className="rounded-card border border-line bg-card p-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="recent-activity-heading"
            className="text-card-title font-bold text-ink"
          >
            {strings.today.recentActivity}
          </h2>
          <p className="text-small text-muted">{strings.today.lastFiveInvoices}</p>
        </div>

        {recentInvoices.length === 0 ? (
          <p className="mt-2 text-small text-muted">
            {strings.today.noRecentInvoices}
          </p>
        ) : (
          <table className="mt-2 w-full table-fixed text-table">
            <thead>
              <tr className="h-table-head border-b border-row text-left text-small text-muted">
                <th scope="col" className="w-[65%] pr-3 font-semibold">
                  {strings.today.invoice}
                </th>
                <th scope="col" className="w-[35%] text-right font-semibold">
                  {strings.today.total}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-row">
              {recentInvoices.map((invoice) => (
                <tr key={invoice.id} className="h-table-row">
                  <td className="pr-3 align-middle">
                    <div className="flex min-w-0 items-center gap-2">
                      <p className="shrink-0 font-semibold text-ink">
                        {invoice.number}
                      </p>
                      <StatusPill
                        tone={invoice.voided ? "neutral" : "success"}
                      >
                        {invoice.voided
                          ? strings.today.voided
                          : strings.today.recorded}
                      </StatusPill>
                      <p className="truncate text-small text-muted">
                        {invoice.customerName ?? strings.today.cashSale} ·{" "}
                        {formatAddisDate(addisToday(new Date(invoice.issuedAt)))} ·{" "}
                        {invoice.type}
                      </p>
                    </div>
                  </td>
                  <td
                    className={`text-right font-bold tabular-nums ${
                      invoice.voided ? "text-muted" : "text-ink"
                    }`}
                  >
                    {formatEtb(invoice.total)}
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
