import { redirect } from "next/navigation";
import { AdjustForm } from "@/components/stock/adjust-form";
import { OWNER_WAREHOUSE } from "@/lib/roles";
import { ApiRequestError } from "@/lib/server/backend";
import { UnauthorizedError } from "@/lib/server/errors";
import { getItems } from "@/lib/server/items";
import { requireSession } from "@/lib/server/session";

type AdjustStockPageProps = {
  searchParams: Promise<{ itemId?: string | string[] }>;
};

// One job: add or remove stock with a required reason and a live balance.
// API calls: /api/auth/me, GET /api/items and POST /api/stock/adjust.
export default async function AdjustStockPage({
  searchParams,
}: AdjustStockPageProps) {
  const { token } = await requireSession(OWNER_WAREHOUSE);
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

  return <AdjustForm items={items} initialItemId={initialItemId} />;
}
