import { redirect } from "next/navigation";
import { StockList } from "@/components/stock/stock-list";
import { ALL_ROLES, ROLES } from "@/lib/roles";
import { ApiRequestError } from "@/lib/server/backend";
import { UnauthorizedError } from "@/lib/server/errors";
import { getItems } from "@/lib/server/items";
import { requireSession } from "@/lib/server/session";

// One job: show every item with its base-unit balance and low-stock signal.
// API calls: /api/auth/me and GET /api/items.
export default async function StockPage() {
  const { token, user } = await requireSession(ALL_ROLES);

  let items;
  try {
    items = await getItems(token);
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
    <StockList
      items={items}
      canWrite={user.role === ROLES.owner || user.role === ROLES.warehouse}
      canSeeMovements={user.role !== ROLES.sales}
    />
  );
}
