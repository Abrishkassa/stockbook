import { redirect } from "next/navigation";
import {
  FilterCard,
  filterInputClass,
  filterLabelClass,
} from "@/components/reports/filter-card";
import { DailyTotals } from "@/components/reports/daily-totals";
import { ReportCard } from "@/components/reports/report-card";
import { ReportShell } from "@/components/reports/report-shell";
import { ReportStateCard } from "@/components/reports/report-state";
import type { ItemListItem, StockMovements } from "@/lib/api/types";
import { addisToday, formatAddisDate, formatAddisDateTime } from "@/lib/dates";
import type { RawSearchParams } from "@/lib/history";
import { formatEtb } from "@/lib/money";
import {
  readMovementRange,
  validateReportRange,
  type ReportColumn,
  type ReportRow,
} from "@/lib/reports";
import { OWNER_WAREHOUSE_ACCOUNTANT, ROLES } from "@/lib/roles";
import { ApiRequestError } from "@/lib/server/backend";
import { getBusinessName } from "@/lib/server/business";
import { UnauthorizedError } from "@/lib/server/errors";
import { getItems } from "@/lib/server/items";
import { getStockMovements } from "@/lib/server/stock-movements";
import { requireSession } from "@/lib/server/session";
import {
  movementQuantityLabel,
  movementTypeLabel,
  readMovementFilters,
  STOCK_MOVEMENT_TYPES,
  type MovementFilters,
} from "@/lib/stock-movements";
import { fmt } from "@/lib/i18n";
import { getRequestI18n } from "@/lib/i18n/server";

type MovementsPageProps = {
  searchParams: Promise<RawSearchParams>;
};

// One job: the stock movement audit report without leaking financial fields to Warehouse.
// API calls: /api/auth/me, GET /api/items and GET /api/stock/movements after Preview.
export default async function StockMovementsPage({
  searchParams,
}: MovementsPageProps) {
  const { strings, locale } = await getRequestI18n();
  const { token, user } = await requireSession(OWNER_WAREHOUSE_ACCOUNTANT);
  const params = await searchParams;
  const today = addisToday();
  const range = readMovementRange(params, today);
  const filters: MovementFilters = {
    ...readMovementFilters(params),
    from: range.from,
    to: range.to,
  };
  const previewed = params.preview === "1";
  const rangeError = validateReportRange(filters.from, filters.to, strings);
  const canSeeFinancials =
    user.role === ROLES.owner || user.role === ROLES.accountant;

  let items: ItemListItem[] = [];
  let movements: StockMovements = { movements: [], dailyTotals: [] };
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

  if (previewed && !rangeError && !loadError) {
    try {
      movements = await getStockMovements(token, filters);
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

  const columns: ReportColumn[] = [
    { key: "date", label: strings.reports.columns.date },
    { key: "item", label: strings.reports.columns.item, bold: true },
    { key: "type", label: strings.reports.columns.type },
    {
      key: "quantity",
      label: strings.reports.columns.quantity,
      numeric: true,
      bold: true,
    },
    { key: "supplier", label: strings.reports.columns.supplier },
    ...(canSeeFinancials
      ? [
          {
            key: "cost",
            label: strings.reports.columns.cost,
            numeric: true,
          } satisfies ReportColumn,
          { key: "invoice", label: strings.reports.columns.invoice } satisfies ReportColumn,
        ]
      : []),
    { key: "reason", label: strings.reports.columns.reason },
  ];

  const rows: ReportRow[] = movements.movements.map((movement) => {
    const supplier =
      [movement.supplierName, movement.documentRef].filter(Boolean).join(" · ") ||
      strings.reports.noValue;
    const cells = [
      formatAddisDateTime(movement.occurredAt, locale),
      movement.itemName ?? strings.reports.noValue,
      movementTypeLabel(movement.type, strings),
      movementQuantityLabel(movement.quantity, movement.unit, locale),
      supplier,
      ...(canSeeFinancials
        ? [
            movement.unitCost === null || movement.unitCost === undefined
              ? strings.reports.noValue
              : formatEtb(movement.unitCost, locale),
            [movement.invoiceNumber, movement.customerName]
              .filter(Boolean)
              .join(" · ") || strings.reports.noValue,
          ]
        : []),
      movement.reason ?? strings.reports.noValue,
    ];

    return { cells };
  });

  return (
    <ReportShell
      active="/stock/movements"
      title={strings.reports.tabs.movements}
      role={user.role}
    >
      <FilterCard action="/stock/movements" error={rangeError}>
        <div>
          <label htmlFor="movement-item" className={filterLabelClass}>
            {strings.reports.item}
          </label>
          <select
            id="movement-item"
            name="itemId"
            defaultValue={readMovementFilters(params).itemId}
            className={filterInputClass}
          >
            <option value="">{strings.reports.allItems}</option>
            {items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="movement-type" className={filterLabelClass}>
            {strings.reports.type}
          </label>
          <select
            id="movement-type"
            name="type"
            defaultValue={readMovementFilters(params).type}
            className={filterInputClass}
          >
            <option value="">{strings.reports.allTypes}</option>
            {STOCK_MOVEMENT_TYPES.map((type) => (
              <option key={type} value={type}>
                {movementTypeLabel(type, strings)}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="movement-from" className={filterLabelClass}>
            {strings.reports.from}
          </label>
          <input
            id="movement-from"
            name="from"
            type="date"
            defaultValue={filters.from}
            className={filterInputClass}
          />
        </div>

        <div>
          <label htmlFor="movement-to" className={filterLabelClass}>
            {strings.reports.to}
          </label>
          <input
            id="movement-to"
            name="to"
            type="date"
            defaultValue={filters.to}
            className={filterInputClass}
          />
        </div>
      </FilterCard>

      {!previewed ? (
        <ReportStateCard
          title={strings.reports.preview}
          body={strings.reports.choosePrompt}
        />
      ) : loadError ? (
        <ReportStateCard
          title={strings.reports.loadError}
          body={strings.errors.retryHint}
        />
      ) : rangeError ? null : (
        <>
          {movements.dailyTotals.length > 0 ? (
            <DailyTotals totals={movements.dailyTotals} />
          ) : null}
          <ReportCard
            businessName={getBusinessName()}
            title={strings.reports.movementsTitle}
            dateLine={fmt(strings.reports.reportDates, {
              from: formatAddisDate(filters.from, locale),
              to: formatAddisDate(filters.to, locale),
            })}
            generatedAt={fmt(strings.reports.generated, {
              value: formatAddisDateTime(new Date(), locale),
            })}
            columns={columns}
            rows={rows}
            countLabel={fmt(strings.reports.countMovements, {
              count: rows.length,
            })}
            emptyMessage={strings.reports.emptyMovements}
            rangeTo={filters.to}
          />
        </>
      )}
    </ReportShell>
  );
}
