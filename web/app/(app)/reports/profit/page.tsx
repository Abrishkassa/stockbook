import Link from "next/link";
import { redirect } from "next/navigation";
import { ProfitFilterStrip } from "@/components/reports/profit-filter-strip";
import { ReportCard } from "@/components/reports/report-card";
import { ReportShell } from "@/components/reports/report-shell";
import { ReportStateCard } from "@/components/reports/report-state";
import type { ItemListItem, ProfitReport } from "@/lib/api/types";
import { addisToday, formatAddisDate, formatAddisDateTime } from "@/lib/dates";
import type { RawSearchParams } from "@/lib/history";
import { formatEtbAmount } from "@/lib/money";
import {
  buildProfitPath,
  profitHasUnknownMargin,
  profitMarginText,
  profitPercentText,
  profitPeriodColumns,
  profitPeriodRows,
  profitProductColumns,
  profitProductRows,
  profitQueryString,
  readProfitFilters,
} from "@/lib/reports";
import { ROLES } from "@/lib/roles";
import { ApiRequestError } from "@/lib/server/backend";
import { getBusinessName } from "@/lib/server/business";
import { UnauthorizedError } from "@/lib/server/errors";
import { getItems } from "@/lib/server/items";
import { getProfitReport } from "@/lib/server/reports";
import { requireSession } from "@/lib/server/session";
import { strings } from "@/lib/strings";

type ProfitPageProps = {
  searchParams: Promise<RawSearchParams>;
};

type StatTileProps = {
  label: string;
  value: string;
  suffix?: string;
  numeric?: boolean;
};

function StatTile({ label, value, suffix, numeric = true }: StatTileProps) {
  return (
    <div className="min-w-0 rounded-card border border-line bg-card px-3 py-2">
      <p className="truncate text-small font-semibold text-muted">{label}</p>
      <p
        className={`mt-0.5 truncate font-bold text-ink ${
          numeric ? "text-stat tabular-nums" : "text-card-title"
        }`}
      >
        {value}
        {suffix ? (
          <span className="ml-1 text-small font-semibold text-muted">
            {suffix}
          </span>
        ) : null}
      </p>
    </div>
  );
}

// One job: gross profit for a range of Addis business days.
// API calls: /api/auth/me, GET /api/items and GET /api/reports/profit after Preview.
export default async function ProfitPage({ searchParams }: ProfitPageProps) {
  const { token, user } = await requireSession([ROLES.owner]);
  const params = await searchParams;
  const today = addisToday();
  const filters = readProfitFilters(params, today);

  let items: ItemListItem[] = [];
  let report: ProfitReport | null = null;
  let loadError = false;

  try {
    items = await getItems(token);
    if (filters.preview && !filters.error) {
      report = await getProfitReport(token, profitQueryString(filters));
    }
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      redirect("/api/session/expired");
    }
    if (error instanceof ApiRequestError && error.status === 403) {
      redirect("/forbidden");
    }
    loadError = true;
  }

  const summary = report?.summary;
  const coverage =
    summary === undefined
      ? null
      : profitPercentText(summary.costCoveragePercent);
  const showPendingLink =
    summary !== undefined &&
    (summary.costCoveragePercent === null ||
      summary.costCoveragePercent < 1);
  const margin = summary ? profitMarginText(summary.marginPercent) : "—";
  const periodTitle =
    filters.tab === "product"
      ? strings.reports.profit.titleProduct
      : strings.reports.profit.titlePeriod;

  return (
    <ReportShell
      active="/reports/profit"
      title={strings.reports.profit.title}
      role={user.role}
    >
      <ProfitFilterStrip filters={filters} items={items} today={today} />

      {!filters.preview ? (
        <ReportStateCard
          title={strings.reports.profit.title}
          body={strings.reports.profit.previewHint}
        />
      ) : filters.error ? (
        <ReportStateCard
          title={strings.reports.loadError}
          body={filters.error}
        />
      ) : loadError || !report || !summary ? (
        <ReportStateCard
          title={strings.reports.profit.loadError}
          body={strings.errors.retryHint}
        />
      ) : (
        <>
          <section
            aria-label={strings.reports.profit.title}
            className="grid grid-cols-2 gap-2 xl:grid-cols-5"
          >
            <StatTile
              label={strings.reports.profit.sales}
              value={formatEtbAmount(String(summary.revenue))}
              suffix={strings.currency}
            />
            <StatTile
              label={strings.reports.profit.costOfGoods}
              value={formatEtbAmount(String(summary.costOfGoods))}
              suffix={strings.currency}
            />
            <StatTile
              label={strings.reports.profit.grossProfit}
              value={formatEtbAmount(String(summary.grossProfit))}
              suffix={strings.currency}
            />
            <StatTile
              label={strings.reports.profit.margin}
              value={margin}
              numeric={false}
            />
            <StatTile
              label={strings.reports.profit.cashCollected}
              value={formatEtbAmount(String(summary.collectionsTotal))}
              suffix={strings.currency}
            />
          </section>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-small">
            <p className="font-semibold text-muted">
              {coverage === null
                ? strings.reports.profit.coverageMissing
                : strings.reports.profit.coverage(coverage)}
            </p>
            {showPendingLink ? (
              <Link
                href="/stock/pending-costs"
                className="font-semibold text-primary underline-offset-2 hover:underline"
              >
                {strings.reports.profit.coverageLink}
              </Link>
            ) : null}
            {summary.voidedRevenue !== 0 ? (
              <p className="font-semibold text-warning-text">
                {strings.reports.profit.voids(
                  `${formatEtbAmount(String(summary.voidedRevenue))} ${
                    strings.currency
                  }`,
                )}
              </p>
            ) : null}
            {summary.marginPercent === null ? (
              <p className="font-semibold text-warning-text">
                {strings.reports.profit.noCostNote}
              </p>
            ) : null}
          </div>

          <nav
            aria-label={strings.reports.profit.title}
            className="flex flex-nowrap gap-2 overflow-x-auto print:hidden"
          >
            {(
              [
                ["period", strings.reports.profit.tabPeriod],
                ["product", strings.reports.profit.tabProduct],
              ] as const
            ).map(([tab, label]) => {
              const current = filters.tab === tab;
              return (
                <Link
                  key={tab}
                  href={buildProfitPath({ ...filters, tab })}
                  aria-current={current ? "page" : undefined}
                  className={`inline-flex min-h-touch shrink-0 items-center whitespace-nowrap rounded-tab px-3 text-small xl:min-h-report-tab ${
                    current
                      ? "bg-primary font-bold text-white"
                      : "border border-line bg-card font-semibold text-ink hover:bg-page"
                  }`}
                >
                  {label}
                </Link>
              );
            })}
          </nav>

          {profitHasUnknownMargin(report) &&
          summary.marginPercent !== null ? (
            <p className="text-small font-semibold text-warning-text">
              {strings.reports.profit.noCostNote}
            </p>
          ) : null}

          <ReportCard
            businessName={getBusinessName()}
            title={periodTitle}
            dateLine={strings.reports.reportDates(
              formatAddisDate(filters.from),
              formatAddisDate(filters.to),
            )}
            generatedAt={strings.reports.generated(
              formatAddisDateTime(new Date()),
            )}
            columns={
              filters.tab === "product"
                ? profitProductColumns()
                : profitPeriodColumns()
            }
            rows={
              filters.tab === "product"
                ? profitProductRows(report)
                : profitPeriodRows(report)
            }
            countLabel={
              filters.tab === "product"
                ? strings.reports.profit.countProducts(report.products.length)
                : strings.reports.profit.countPeriods(report.rows.length)
            }
            emptyMessage={
              filters.tab === "product"
                ? strings.reports.profit.emptyProduct
                : strings.reports.profit.emptyPeriod
            }
            rangeTo={filters.to}
          />
        </>
      )}
    </ReportShell>
  );
}
