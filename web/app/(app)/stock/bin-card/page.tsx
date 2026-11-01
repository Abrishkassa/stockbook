import { redirect } from "next/navigation";
import {
  FilterCard,
  filterInputClass,
  filterLabelClass,
} from "@/components/reports/filter-card";
import { ReportCard } from "@/components/reports/report-card";
import { ReportShell } from "@/components/reports/report-shell";
import { ReportStateCard } from "@/components/reports/report-state";
import type { BinCardEntry, ItemListItem } from "@/lib/api/types";
import { addisToday, formatAddisDate, formatAddisDateTime } from "@/lib/dates";
import type { RawSearchParams } from "@/lib/history";
import {
  binCardColumns,
  binCardReport,
  binCardRows,
  readBinCardFilters,
  validateReportRange,
} from "@/lib/reports";
import { ALL_ROLES } from "@/lib/roles";
import { ApiRequestError } from "@/lib/server/backend";
import { getBusinessName } from "@/lib/server/business";
import { UnauthorizedError } from "@/lib/server/errors";
import { getBinCard, getItems } from "@/lib/server/items";
import { requireSession } from "@/lib/server/session";
import { fmt } from "@/lib/i18n";
import { getRequestI18n } from "@/lib/i18n/server";

type BinCardPageProps = {
  searchParams: Promise<RawSearchParams>;
};

// One job: one item's movements for a date range with opening and closing balances.
// API calls: /api/auth/me, GET /api/items and GET /api/stock/bincard/{itemId}.
export default async function StockBinCardPage({
  searchParams,
}: BinCardPageProps) {
  const { strings, locale } = await getRequestI18n();
  const { token, user } = await requireSession(ALL_ROLES);
  const params = await searchParams;
  const today = addisToday();
  const filters = readBinCardFilters(params, today);
  const rangeError = validateReportRange(filters.from, filters.to);
  const itemMissing = filters.preview && filters.itemId === "";

  let items: ItemListItem[] = [];
  let entries: BinCardEntry[] = [];
  let loadError = false;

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

  if (filters.preview && filters.itemId && !rangeError && !loadError) {
    try {
      entries = await getBinCard(token, filters.itemId);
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

  const report = binCardReport(entries, filters.from, filters.to);
  const item = items.find((candidate) => candidate.id === filters.itemId);

  return (
    <ReportShell
      active="/stock/bin-card"
      title={strings.reports.tabs.binCard}
      role={user.role}
    >
      <FilterCard
        action="/stock/bin-card"
        error={rangeError ?? (itemMissing ? strings.reports.itemRequired : null)}
      >
        <div>
          <label htmlFor="bin-card-item" className={filterLabelClass}>
            {strings.reports.item}
          </label>
          <select
            id="bin-card-item"
            name="itemId"
            required
            defaultValue={filters.itemId}
            className={filterInputClass}
          >
            <option value="">{strings.reports.chooseItem}</option>
            {items.map((candidate) => (
              <option key={candidate.id} value={candidate.id}>
                {candidate.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="bin-card-from" className={filterLabelClass}>
            {strings.reports.from}
          </label>
          <input
            id="bin-card-from"
            name="from"
            type="date"
            defaultValue={filters.from}
            className={filterInputClass}
          />
        </div>

        <div>
          <label htmlFor="bin-card-to" className={filterLabelClass}>
            {strings.reports.to}
          </label>
          <input
            id="bin-card-to"
            name="to"
            type="date"
            defaultValue={filters.to}
            className={filterInputClass}
          />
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
      ) : rangeError || itemMissing ? (
        <ReportStateCard
          title={strings.reports.itemRequired}
          body={strings.reports.choosePrompt}
        />
      ) : report.rows.length === 0 ? (
        <ReportStateCard
          title={strings.reports.emptyBinCard}
          body={strings.reports.choosePrompt}
        />
      ) : (
        <ReportCard
          businessName={getBusinessName()}
          title={fmt(strings.reports.binCardTitleFor, {
            item: item?.name ?? "",
          })}
          dateLine={fmt(strings.reports.reportDates, {
            from: formatAddisDate(filters.from, locale),
            to: formatAddisDate(filters.to, locale),
          })}
          generatedAt={fmt(strings.reports.generated, {
            value: formatAddisDateTime(new Date(), locale),
          })}
          columns={binCardColumns(strings)}
          rows={binCardRows(report, strings, locale)}
          countLabel={fmt(strings.reports.countMovements, {
            count: report.rows.length,
          })}
          emptyMessage={strings.reports.emptyBinCard}
          rangeTo={filters.to}
        />
      )}
    </ReportShell>
  );
}
