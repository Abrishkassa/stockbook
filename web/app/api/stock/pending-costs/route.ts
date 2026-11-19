import { NextResponse } from "next/server";
import type { PendingCostRow } from "@/lib/api/types";
import { OWNER_ACCOUNTANT } from "@/lib/roles";
import { authedFetch } from "@/lib/server/backend";
import { routeErrorResponse } from "@/lib/server/route-errors";
import { requireSession } from "@/lib/server/session";

export async function GET(): Promise<NextResponse> {
  try {
    const { token } = await requireSession(OWNER_ACCOUNTANT, "api");
    const result = await authedFetch<PendingCostRow[]>(
      "/api/stock/pending-costs?limit=200",
      token,
    );

    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return routeErrorResponse(error);
  }
}
