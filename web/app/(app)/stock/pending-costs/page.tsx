import { redirect } from "next/navigation";
import { PendingCosts } from "@/components/stock/pending-costs";
import type { PendingCostRow } from "@/lib/api/types";
import { OWNER_ACCOUNTANT } from "@/lib/roles";
import { ApiRequestError } from "@/lib/server/backend";
import { UnauthorizedError } from "@/lib/server/errors";
import { getPendingCosts } from "@/lib/server/pending-costs";
import { requireSession } from "@/lib/server/session";

// One job: fill in the purchase cost of received lines that were saved without one.
// API calls: /api/auth/me and GET /api/stock/pending-costs.
export default async function PendingCostsPage() {
  const { token } = await requireSession(OWNER_ACCOUNTANT);

  let rows: PendingCostRow[];
  try {
    rows = await getPendingCosts(token);
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      redirect("/api/session/expired");
    }
    if (error instanceof ApiRequestError && error.status === 403) {
      redirect("/forbidden");
    }
    throw error;
  }

  return <PendingCosts rows={rows} />;
}
