import { redirect } from "next/navigation";
import { PriceList } from "@/components/prices/price-list";
import type { ItemListItem, PriceListRow } from "@/lib/api/types";
import { buildPriceRows } from "@/lib/prices";
import { OWNER_SALES_ACCOUNTANT } from "@/lib/roles";
import { ApiRequestError } from "@/lib/server/backend";
import { UnauthorizedError } from "@/lib/server/errors";
import { getItems } from "@/lib/server/items";
import { getPrices } from "@/lib/server/prices";
import { requireSession } from "@/lib/server/session";

// One job: show the starting price of every selling unit, with owner-only editing.
// API calls: /api/auth/me, GET /api/items and GET /api/prices.
export default async function PricesPage() {
  const { token, user } = await requireSession(OWNER_SALES_ACCOUNTANT);

  let items: ItemListItem[];
  let listed: PriceListRow[];
  try {
    [items, listed] = await Promise.all([getItems(token), getPrices(token)]);
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      redirect("/api/session/expired");
    }
    if (error instanceof ApiRequestError && error.status === 403) {
      redirect("/forbidden");
    }
    throw error;
  }

  return <PriceList rows={buildPriceRows(items, listed)} role={user.role} />;
}
