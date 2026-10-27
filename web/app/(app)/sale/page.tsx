import { SaleScreen } from "@/components/sale/sale-screen";
import { OWNER_SALES } from "@/lib/roles";
import { getCustomers } from "@/lib/server/customers";
import { getItems } from "@/lib/server/items";
import { requireSession } from "@/lib/server/session";

// One job: record one cash or credit sale with hand-entered prices.
// API calls: /api/auth/me, GET /api/items, GET /api/customers, POST /api/invoices.
export default async function SalePage() {
  const { token } = await requireSession(OWNER_SALES);
  const [items, customers] = await Promise.all([
    getItems(token),
    getCustomers(token),
  ]);

  return <SaleScreen items={items} customers={customers} />;
}
