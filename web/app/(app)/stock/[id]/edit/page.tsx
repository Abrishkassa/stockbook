import { notFound, redirect } from "next/navigation";
import { ItemForm } from "@/components/stock/item-form";
import type { ItemListItem } from "@/lib/api/types";
import { OWNER_WAREHOUSE } from "@/lib/roles";
import { ApiRequestError } from "@/lib/server/backend";
import { UnauthorizedError } from "@/lib/server/errors";
import { getItem } from "@/lib/server/items";
import { requireSession } from "@/lib/server/session";

type EditStockItemPageProps = {
  params: Promise<{ id: string }>;
};

// One job: change an item's name, code, reorder level and selling units.
// API calls: /api/auth/me, GET /api/items/{id} and PATCH /api/items/{id}.
export default async function EditStockItemPage({
  params,
}: EditStockItemPageProps) {
  const { token } = await requireSession(OWNER_WAREHOUSE);
  const { id } = await params;

  let item: ItemListItem;
  try {
    item = await getItem(token, id);
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      redirect("/api/session/expired");
    }
    if (error instanceof ApiRequestError && error.status === 403) {
      redirect("/forbidden");
    }
    if (error instanceof ApiRequestError && error.status === 404) {
      notFound();
    }
    throw error;
  }

  return <ItemForm mode="edit" item={item} />;
}
