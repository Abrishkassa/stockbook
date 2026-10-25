import type { CustomerSummary, DailySummary } from "@/lib/api/types";
import { formatAddisDate } from "@/lib/dates";
import { formatEtb, sumEtb } from "@/lib/money";
import { formatQuantity } from "@/lib/quantity";
import { strings } from "@/lib/strings";
import { StatCard } from "./stat-card";

type TodayScreenProps = {
  businessName: string;
  summary: DailySummary;
  topDebtors: CustomerSummary[];
};

export function TodayScreen({
  businessName,
  summary,
  topDebtors,
}: TodayScreenProps) {
  const hasActivity = summary.totalSales !== 0 || summary.collections !== 0;

  return (
    <div className="space-y-6">
      <header>
        <p className="text-small text-muted">
          {strings.today.header(businessName, formatAddisDate(summary.date))}
        </p>
        <h1 className="mt-1 text-page-title font-bold text-ink">
          {strings.today.title}
        </h1>
      </header>

      <div className="grid grid-cols-2 gap-3">
        <StatCard label={strings.today.sales} value={summary.totalSales} />
        <StatCard label={strings.today.collected} value={summary.collections} />
      </div>

      <section className="rounded-md border border-line bg-card p-4">
        <p className="text-small font-semibold text-muted">
          {strings.today.owed}
        </p>
        <p className="mt-1 text-stat font-extrabold tabular-nums text-ink">
          {formatEtb(summary.totalOwed)}
        </p>
        {summary.overdue > 0 ? (
          <p className="mt-1 text-small font-bold text-danger">
            {strings.today.overdue(formatEtb(summary.overdue))}
          </p>
        ) : null}
      </section>

      <p className="text-small text-muted">
        {strings.today.voids(
          sumEtb(summary.voids, summary.paymentVoids),
          formatEtb(summary.netSales),
        )}
      </p>

      {!hasActivity ? (
        <p className="text-small text-muted">{strings.today.noActivity}</p>
      ) : null}

      <section aria-labelledby="debtors-heading">
        <h2 id="debtors-heading" className="text-body font-bold text-ink">
          {strings.today.whoOwesMost}
        </h2>

        {topDebtors.length === 0 ? (
          <p className="mt-2 text-small text-muted">
            {strings.today.noDebtors}
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {topDebtors.map((customer) => (
              <li
                key={customer.id}
                className="flex items-start justify-between gap-4 py-3"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold text-ink">
                    {customer.name}
                  </p>
                  {customer.overdue > 0 ? (
                    <p className="mt-1 text-small font-bold text-danger">
                      {strings.today.debtorOverdue(formatEtb(customer.overdue))}
                    </p>
                  ) : null}
                </div>
                <p className="shrink-0 text-body font-bold tabular-nums text-ink">
                  {formatEtb(customer.balanceOwed)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="low-stock-heading">
        <h2 id="low-stock-heading" className="text-body font-bold text-ink">
          {strings.today.runningLow}
        </h2>

        {summary.lowStock.length === 0 ? (
          <p className="mt-2 text-small text-muted">
            {strings.today.noLowStock}
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {summary.lowStock.map((item) => (
              <li
                key={item.itemId}
                className="flex items-center justify-between gap-4 py-3"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold text-ink">
                    {item.name}
                  </p>
                  <p className="mt-1 text-small text-muted">
                    {strings.today.reorderAt(
                      formatQuantity(item.reorderLevel),
                      item.baseUnit,
                    )}
                  </p>
                </div>
                <p className="shrink-0 text-small font-bold text-danger">
                  {strings.today.left(
                    formatQuantity(item.balance),
                    item.baseUnit,
                  )}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {summary.customerCredit > 0 ? (
        <p className="text-small text-muted">
          {strings.today.customerCredit(formatEtb(summary.customerCredit))}
        </p>
      ) : null}
    </div>
  );
}
