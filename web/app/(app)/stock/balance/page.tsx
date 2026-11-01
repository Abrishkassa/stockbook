import { redirect } from "next/navigation";
import {
  FilterCard,
  filterCheckClass,
  filterInputClass,
  filterLabelClass,
} from "@/components/reports/filter-card";
import { ReportCard } from "@/components/reports/report-card";
import { ReportShell } from "@/components/reports/report-shell";
import { ReportStateCard } from "@/components/reports/report-state";
import type { ItemListItem } from "@/lib/api/types";
import { addisToday, formatAddisDate, formatAddisDateTime } from "@/lib/dates";
import type { RawSearchParams } from "@/lib/history";
import {
  balanceColumns,
  balanceRows,
  filterBalanceItems,
  readBalanceFilters,
} from "@/lib/reports";
import { ALL_ROLES } from "@/lib/roles";
import { ApiRequestError } from "@/lib/server/backend";
import { getBusinessName } from "@/lib/server/business";
import { UnauthorizedError } from "@/lib/server/errors";
import { getItems } from "@/lib/server/items";
import { requireSession } from "@/lib/server/session";
import { fmt } from "@/lib/i18n";
import { getRequestI18n } from "@/lib/i18n/server";

type BalancePageProps = {
  searchParams: Promise<RawSearchParams>;
};

// One job: a printable balance report for every item the role may read.
// API calls: /api/auth/me and GET /api/items, only after Preview.
export default async function StockBalancePage({
  searchParams,
}: BalancePageProps) {
  const { strings, locale } = await getRequestI18n();
  const { token, user } = await requireSession(ALL_ROLES);
  const params = await searchParams;
  const today = addisToday();
  const filters = readBalanceFilters(params, today);

  let items: ItemListItem[] = [];
  let loadError = false;

  if (filters.preview) {
    try {
      items = await getItems(token);
    } catch (error) {
      if (error instanceof UnauthorizedError) {
        redirect("/api/session/expired");
      }
      if (error instanceof ApiRequestError && error.status === 403) {
        redirect("/forbidden");
      }
      loadError = true;
    }
  }

  const visible = filterBalanceItems(
    [...items].sort((a, b) => a.name.localeCompare(b.name, locale)),
    filters,
    locale,
  );

  return (
    <ReportShell
      active="/stock/balance"
      title={strings.reports.tabs.balance}
      role={user.role}
    >
      <FilterCard action="/stock/balance">
        <div>
          <label htmlFor="balance-as-of" className={filterLabelClass}>
            {strings.reports.asOf}
          </label>
          <input
            id="balance-as-of"
            name="asOf"
            type="date"
            defaultValue={today}
            disabled
            className={filterInputClass}
          />
          <p className="mt-1 text-report-meta text-muted">
            {strings.reports.currentBalance}
          </p>
        </div>

        <div>
          <label htmlFor="balance-search" className={filterLabelClass}>
            {strings.reports.itemSearch}
          </label>
          <input
            id="balance-search"
            name="q"
            type="search"
            defaultValue={filters.q}
            placeholder={strings.reports.itemSearchPlaceholder}
            className={filterInputClass}
          />
        </div>

        <div>
          <span className={filterLabelClass}>{strings.reports.filters}</span>
          <label className={filterCheckClass} htmlFor="balance-low">
            <input
              id="balance-low"
              name="low"
              type="checkbox"
              value="1"
              defaultChecked={filters.lowOnly}
              className="size-4 accent-primary"
            />
            {strings.reports.lowOnly}
          </label>
          <label className={filterCheckClass} htmlFor="balance-zero">
            <input
              id="balance-zero"
              name="zero"
              type="checkbox"
              value="1"
              defaultChecked={filters.showZero}
              className="size-4 accent-primary"
            />
            {strings.reports.showZero}
          </label>
        </div>
      </FilterCard>

      {!filters.preview ? (
        <ReportStateCard
          title={strings.reports.preview}
          body={strings.reports.choosePrompt}
        />
      ) : loadError ? (
        <ReportStateCard
          title={strings.reports.loadError}
          body={strings.errors.retryHint}
        />
      ) : (
        <ReportCard
          businessName={getBusinessName()}
          title={strings.reports.balanceTitle}
          dateLine={fmt(strings.reports.asOfLine, {
            date: formatAddisDate(filters.asOf, locale),
          })}
          generatedAt={fmt(strings.reports.generated, {
            value: formatAddisDateTime(new Date(), locale),
          })}
          columns={balanceColumns(strings)}
          rows={balanceRows(visible, strings)}
          countLabel={fmt(strings.reports.countItems, {
            count: visible.length,
          })}
          emptyMessage={strings.reports.emptyBalance}
          rangeTo={filters.asOf}
        />
      )}
    </ReportShell>
  );
}
