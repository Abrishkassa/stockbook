import type { ReactNode } from "react";
import { HBarList } from "@/components/charts/h-bar-list";
import { StatusPill } from "@/components/status-pill";
import type {
  CustomerSummary,
  DailySummary,
  InvoiceListItem,
} from "@/lib/api/types";
import { addisToday, formatAddisDate } from "@/lib/dates";
import { formatEtb } from "@/lib/money";
import { formatQuantity } from "@/lib/quantity";
import { strings } from "@/lib/strings";
import type { OwnerProductItem } from "./owner-home-data";

type PanelProps = {
  className?: string;
};

type PanelCardProps = PanelProps & {
  id: string;
  title: string;
  hint?: string;
  children: ReactNode;
};

function PanelCard({ id, title, hint, children, className = "" }: PanelCardProps) {
  return (
    <section
      aria-labelledby={id}
      className={`min-w-0 rounded-card border border-line bg-card p-3 ${className}`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <h2 id={id} className="text-card-title font-bold text-ink">
          {title}
        </h2>
        {hint ? <p className="text-small text-muted">{hint}</p> : null}
      </div>
      {children}
    </section>
  );
}

function PanelError() {
  return (
    <p className="mt-2 text-small font-semibold text-danger" role="status">
      {strings.home.couldNotLoad}
    </p>
  );
}

/** Below-the-fold ranking; the margin and warning mark are written as text. */
export function OwnerProductsCard({
  items,
  failed,
  className,
}: PanelProps & {
  items: readonly OwnerProductItem[];
  failed: boolean;
}) {
  return (
    <PanelCard
      id="top-products-heading"
      title={strings.home.topProducts}
      hint={strings.home.topProductsHint}
      className={className}
    >
      {failed ? (
        <PanelError />
      ) : (
        <HBarList
          className="mt-2"
          items={items}
          ariaLabel={strings.home.topProducts}
          secondaryHeading={strings.home.margin}
        />
      )}
    </PanelCard>
  );
}

/** Keeps the existing customer source and the existing table treatment. */
export function OwnerDebtorsCard({
  debtors,
  failed,
  className,
}: PanelProps & {
  debtors: readonly CustomerSummary[] | null;
  failed: boolean;
}) {
  return (
    <PanelCard
      id="debtors-heading"
      title={strings.today.whoOwesMost}
      className={className}
    >
      {failed || debtors === null ? (
        <PanelError />
      ) : debtors.length === 0 ? (
        <p className="mt-2 text-small text-muted">{strings.today.noDebtors}</p>
      ) : (
        <table className="mt-2 w-full table-fixed text-table">
          <thead>
            <tr className="h-table-head border-b border-row text-left text-small text-muted">
              <th scope="col" className="w-[62%] pr-3 font-semibold">
                {strings.today.customer}
              </th>
              <th scope="col" className="w-[38%] text-right font-semibold">
                {strings.today.owedAmount}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-row">
            {debtors.map((customer) => (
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
                        ? strings.today.debtorOverdue(formatEtb(customer.overdue))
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
    </PanelCard>
  );
}

type LowStockItem = DailySummary["lowStock"][number];

/** Keeps the existing daily-summary low-stock source. */
export function OwnerLowStockCard({
  items,
  failed,
  className,
}: PanelProps & {
  items: readonly LowStockItem[] | null;
  failed: boolean;
}) {
  return (
    <PanelCard
      id="low-stock-heading"
      title={strings.today.runningLow}
      className={className}
    >
      {failed || items === null ? (
        <PanelError />
      ) : items.length === 0 ? (
        <p className="mt-2 text-small text-muted">
          {strings.today.noLowStock}
        </p>
      ) : (
        <ul className="mt-2 divide-y divide-row">
          {items.map((item) => (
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
    </PanelCard>
  );
}

/** Last on the screen, below the fold, using the existing invoice source. */
export function OwnerRecentActivityCard({
  invoices,
  failed,
  className,
}: PanelProps & {
  invoices: readonly InvoiceListItem[] | null;
  failed: boolean;
}) {
  return (
    <PanelCard
      id="recent-activity-heading"
      title={strings.today.recentActivity}
      hint={strings.today.lastFiveInvoices}
      className={className}
    >
      {failed || invoices === null ? (
        <PanelError />
      ) : invoices.length === 0 ? (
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
            {invoices.map((invoice) => (
              <tr key={invoice.id} className="h-table-row">
                <td className="pr-3 align-middle">
                  <div className="flex min-w-0 items-center gap-2">
                    <p className="shrink-0 font-semibold text-ink">
                      {invoice.number}
                    </p>
                    <StatusPill tone={invoice.voided ? "neutral" : "success"}>
                      {invoice.voided
                        ? strings.today.voided
                        : strings.today.recorded}
                    </StatusPill>
                    <p className="truncate text-small text-muted">
                      {invoice.customerName ?? strings.today.cashSale} ·{" "}
                      {formatAddisDate(
                        addisToday(new Date(invoice.issuedAt)),
                      )}{" "}
                      · {invoice.type}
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
    </PanelCard>
  );
}
