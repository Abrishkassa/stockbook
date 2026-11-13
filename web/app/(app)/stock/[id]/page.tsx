import { notFound, redirect } from "next/navigation";
import { StockDetail } from "@/components/stock/stock-detail";
import type { BinCardEntry, ItemListItem } from "@/lib/api/types";
import { ALL_ROLES, ROLES } from "@/lib/roles";
import { ApiRequestError } from "@/lib/server/backend";
import { UnauthorizedError } from "@/lib/server/errors";
import { getBinCard, getItem } from "@/lib/server/items";
import { requireSession } from "@/lib/server/session";

type StockDetailPageProps = {
  params: Promise<{ id: string }>;
};

// One job: show one item's current balance and complete bin card.
// API calls: /api/auth/me, GET /api/items/{id} and GET /api/stock/bincard/{id}.
export default async function StockDetailPage({
  params,
}: StockDetailPageProps) {
  const { token, user } = await requireSession(ALL_ROLES);
  const { id } = await params;

  let item: ItemListItem;
  let entries: BinCardEntry[];
  try {
    [item, entries] = await Promise.all([
      getItem(token, id),
      getBinCard(token, id),
    ]);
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

  return (
    <StockDetail
      item={item}
      entries={entries}
      canWrite={user.role === ROLES.owner || user.role === ROLES.warehouse}
      role={user.role}
    />
  );
}
