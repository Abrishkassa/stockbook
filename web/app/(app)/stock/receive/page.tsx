import { redirect } from "next/navigation";
import { ReceiveForm } from "@/components/stock/receive-form";
import { OWNER_WAREHOUSE, ROLES } from "@/lib/roles";
import { ApiRequestError } from "@/lib/server/backend";
import { UnauthorizedError } from "@/lib/server/errors";
import { getItems } from "@/lib/server/items";
import { requireSession } from "@/lib/server/session";

type ReceiveStockPageProps = {
  searchParams: Promise<{ itemId?: string | string[] }>;
};

// One job: record a delivery into one item's base-unit stock.
// API calls: /api/auth/me, GET /api/items and POST /api/stock/receive.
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
    <ReceiveForm
      items={items}
      initialItemId={initialItemId}
      canSetCost={user.role === ROLES.owner}
    />
  );
}
