import { ItemForm } from "@/components/stock/item-form";
import { OWNER_WAREHOUSE } from "@/lib/roles";
import { requireSession } from "@/lib/server/session";

// One job: create the item that stock movements will point at.
// API calls: /api/auth/me and POST /api/items.
export default async function NewStockItemPage() {
  await requireSession(OWNER_WAREHOUSE);

  return <ItemForm mode="create" />;
}
