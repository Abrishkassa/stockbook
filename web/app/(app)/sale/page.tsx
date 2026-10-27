import { SaleScreen } from "@/components/sale/sale-screen";
import { OWNER_SALES } from "@/lib/roles";
import { getCustomers } from "@/lib/server/customers";
import { getItems, getLastPrices } from "@/lib/server/items";
import { requireSession } from "@/lib/server/session";

// One job: record one cash or credit sale with an editable last-price suggestion.
// API calls: /api/auth/me, GET /api/items, GET /api/customers, GET /api/items/last-prices.
export default async function SalePage() {
  const { token } = await requireSession(OWNER_SALES);
  const [items, customers, lastPrices] = await Promise.all([
    getItems(token),
    getCustomers(token),
    // Last price is only a suggestion; never block the sale if it is unavailable.
    getLastPrices(token).catch(() => []),
  ]);

  return (
    <SaleScreen
      items={items}
      customers={customers}
      initialLastPrices={lastPrices}
    />
  );
}
