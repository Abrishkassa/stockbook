import { redirect } from "next/navigation";
import { DeliveryForm } from "@/components/stock/delivery-form";
import { OWNER_WAREHOUSE } from "@/lib/roles";
import { ApiRequestError } from "@/lib/server/backend";
import { UnauthorizedError } from "@/lib/server/errors";
import { getItems } from "@/lib/server/items";
import { requireSession } from "@/lib/server/session";

type ReceiveStockPageProps = {
  searchParams: Promise<{ itemId?: string | string[] }>;
};

// One job: record a supplier delivery with one or more product lines.
// API calls: /api/auth/me, GET /api/items and POST /api/stock/receipts.
export default async function ReceiveStockPage({
  searchParams,
}: ReceiveStockPageProps) {
  const { token, user } = await requireSession(OWNER_WAREHOUSE);
  const query = await searchParams;
  const initialItemId =
    typeof query.itemId === "string" ? query.itemId : undefined;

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
    <DeliveryForm
      items={items}
      initialItemId={initialItemId}
      role={user.role}
    />
  );
}
