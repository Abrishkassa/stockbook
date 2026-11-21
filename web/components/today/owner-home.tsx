import Link from "next/link";
import { BarLineChart } from "@/components/charts/bar-line-chart";
import { DonutChart } from "@/components/charts/donut-chart";
import { PageHeader } from "@/components/ui/page-header";
import type {
  CustomerSummary,
  DailySummary,
  InvoiceListItem,
} from "@/lib/api/types";
import { formatCompactNumber } from "@/lib/charts";
import { formatAddisDate } from "@/lib/dates";
import type {
  HomePeriods,
  HomeRangeKey,
  SettledHomeReports,
} from "@/lib/home";
import { strings } from "@/lib/strings";
import {
  ownerChartPoints,
  ownerDebt,
  ownerDonutSegments,
  ownerHomeModel,
  ownerInsightText,
  ownerProductItems,
} from "./owner-home-data";
import { OwnerKpiRow } from "./owner-kpi";
import {
  OwnerDebtorsCard,
  OwnerLowStockCard,
  OwnerProductsCard,
  OwnerRecentActivityCard,
} from "./owner-panels";
import { PeriodSwitch } from "./period-switch";

type OwnerHomeProps = {
  businessName: string;
  date: string;
  range: HomeRangeKey;
  periods: HomePeriods;
  reports: SettledHomeReports;
  summary: DailySummary | null;
  summaryFailed: boolean;
  customers: CustomerSummary[] | null;
  invoices: InvoiceListItem[] | null;
  invoicesFailed: boolean;
  canSell: boolean;
};

function PanelError() {
  return (
    <p className="mt-2 text-small font-semibold text-danger" role="status">
      {strings.home.couldNotLoad}
    </p>
  );
}

function topDebtors(
  customers: readonly CustomerSummary[] | null,
): CustomerSummary[] | null {
  if (customers === null) return null;

  return [...customers]
    .filter((customer) => customer.balanceOwed > 0)
    .sort((a, b) => b.balanceOwed - a.balanceOwed)
    .slice(0, 3);
}

/** One job: answer what came in, what was kept and who owes the owner. */
export function OwnerHome({
  businessName,
  date,
  range,
  periods,
  reports,
  summary,
  summaryFailed,
  customers,
  invoices,
  invoicesFailed,
  canSell,
}: OwnerHomeProps) {
  const model = ownerHomeModel(reports, periods);
  const data = model.data;
  const debt = ownerDebt(summary, customers, summaryFailed);
  const insight = ownerInsightText(data?.insight ?? null);
  const chartPoints = ownerChartPoints(data?.daily ?? []);
  const donutSegments = ownerDonutSegments(data?.collections ?? null);
  const showDonut = data !== null && data.collections !== null;
  const products = ownerProductItems(data?.topProducts ?? []);
  const debtors = topDebtors(customers);
  const lowStock = summary?.lowStock ?? null;
  const showEmptyDay =
    summary !== null &&
    !summaryFailed &&
    summary.totalSales === 0 &&
    summary.collections === 0;

  return (
    <div className="flex flex-col gap-3">
      <PageHeader
        title={strings.home.title}
        hint={strings.home.header(businessName, formatAddisDate(date))}
        actions={
          <>
            <PeriodSwitch active={range} />
            {canSell ? (
              <Link
                href="/sale"
                className="inline-flex min-h-save items-center rounded-control bg-primary px-3 text-small font-bold text-white"
              >
                {strings.today.startSale}
              </Link>
            ) : null}
          </>
        }
      />

      {insight ? (
        <p
          className="order-2 flex min-w-0 items-center gap-2 rounded-card border border-line bg-card px-3 py-1.5 text-small xl:order-1"
          title={insight}
        >
          <span className="shrink-0 font-bold text-primary">
            {strings.home.insight}
          </span>
          <span className="truncate text-ink">{insight}</span>
        </p>
      ) : null}

      <section
        aria-label={strings.home.title}
        className="order-1 xl:order-2"
      >
        <OwnerKpiRow tiles={model.tiles} debt={debt} />
      </section>

      {showEmptyDay ? (
        <p className="order-3 rounded-card border border-dashed border-line bg-card px-3 py-2 text-small font-semibold text-muted">
          {strings.today.noActivity}
        </p>
      ) : null}

      <div className="order-4 grid min-w-0 gap-3 xl:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)]">
        <section
          aria-labelledby="sales-profit-heading"
          className="min-w-0 rounded-card border border-line bg-card p-3"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
            <h2
              id="sales-profit-heading"
              className="text-card-title font-bold text-ink"
            >
              {strings.home.chartTitle}
            </h2>
            <p className="text-small text-muted">{strings.home.chartHint}</p>
          </div>

          {model.currentFailed ? (
            <PanelError />
          ) : (
            <BarLineChart
              className="mt-1"
              points={chartPoints}
              barLabel={strings.home.sales}
              lineLabel={strings.home.grossProfit}
              ariaLabel={strings.home.chartAria}
              height={170}
            />
          )}
        </section>

        {showDonut ? (
          <section
            aria-labelledby="money-in-heading"
            className="min-w-0 rounded-card border border-line bg-card p-3"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
              <h2
                id="money-in-heading"
                className="text-card-title font-bold text-ink"
              >
                {strings.home.moneyTitle}
              </h2>
              <p className="text-small text-muted">{strings.home.moneyHint}</p>
            </div>
            <DonutChart
              className="mt-2"
              segments={donutSegments}
              ariaLabel={strings.home.moneyAria}
              centerLabel={strings.home.moneyCenter}
              formatValue={(value) =>
                `${formatCompactNumber(value)} ${strings.currency}`
              }
            />
          </section>
        ) : model.currentFailed ? (
          <section
            aria-labelledby="money-in-heading"
            className="min-w-0 rounded-card border border-line bg-card p-3"
          >
            <h2
              id="money-in-heading"
              className="text-card-title font-bold text-ink"
            >
              {strings.home.moneyTitle}
            </h2>
            <PanelError />
          </section>
        ) : null}
      </div>

      <div className="order-5 grid gap-3 xl:grid-cols-2">
        <OwnerProductsCard items={products} failed={model.currentFailed} />
        <div className="grid gap-3">
          <OwnerDebtorsCard debtors={debtors} failed={customers === null} />
          <OwnerLowStockCard items={lowStock} failed={summaryFailed} />
        </div>
      </div>

      <OwnerRecentActivityCard
        className="order-6"
        invoices={invoices}
        failed={invoicesFailed}
      />
    </div>
  );
}
