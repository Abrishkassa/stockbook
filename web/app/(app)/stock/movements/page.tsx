import { redirect } from "next/navigation";
import { StockMovementsScreen } from "@/components/stock/stock-movements-screen";
import type { ItemListItem, StockMovements } from "@/lib/api/types";
import type { RawSearchParams } from "@/lib/history";
import {
  OWNER_WAREHOUSE_ACCOUNTANT,
  ROLES,
} from "@/lib/roles";
import { ApiRequestError } from "@/lib/server/backend";
import { UnauthorizedError } from "@/lib/server/errors";
import { getItems } from "@/lib/server/items";
import { getStockMovements } from "@/lib/server/stock-movements";
import { requireSession } from "@/lib/server/session";
import {
  movementRangeError,
  readMovementFilters,
} from "@/lib/stock-movements";

type MovementsPageProps = {
  searchParams: Promise<RawSearchParams>;
};

// One job: show the stock audit trail without leaking financial fields to Warehouse.
// API calls: /api/auth/me, GET /api/items and GET /api/stock/movements.
export default async function StockMovementsPage({
  searchParams,
}: MovementsPageProps) {
  const { token, user } = await requireSession(OWNER_WAREHOUSE_ACCOUNTANT);
  const filters = readMovementFilters(await searchParams);
  const rangeError = movementRangeError(filters);

  let items: ItemListItem[];
  let movements: StockMovements;
  try {
    items = await getItems(token);
    movements = rangeError
      ? { movements: [], dailyTotals: [] }
      : await getStockMovements(token, filters);
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      redirect("/api/session/expired");
    }
    if (error instanceof ApiRequestError && error.status === 403) {
      redirect("/forbidden");
    }
    throw error;
  }

  return (
    <StockMovementsScreen
      items={items}
      movements={movements.movements}
      dailyTotals={movements.dailyTotals}
      filters={filters}
      rangeError={rangeError}
      canSeeFinancials={
        user.role === ROLES.owner || user.role === ROLES.accountant
      }
      canReceive={
        user.role === ROLES.owner || user.role === ROLES.warehouse
      }
    />
  );
}
