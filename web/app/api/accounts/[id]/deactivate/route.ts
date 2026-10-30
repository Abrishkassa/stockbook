import { NextResponse } from "next/server";
import { z } from "zod";
import { ROLES } from "@/lib/roles";
import { authedFetch } from "@/lib/server/backend";
import { jsonError, routeErrorResponse } from "@/lib/server/route-errors";
import { requireSession } from "@/lib/server/session";

type AccountRouteContext = {
  params: Promise<{ id: string }>;
};

export async function POST(
  _request: Request,
  context: AccountRouteContext,
): Promise<NextResponse> {
  try {
    const { token } = await requireSession([ROLES.owner], "api");
    const { id } = await context.params;
    if (!z.string().uuid().safeParse(id).success) {
      return jsonError(404, "receiving_account_not_found", "Account not found.");
    }

    await authedFetch<void>(`/api/accounts/${id}/deactivate`, token, {
      method: "POST",
    });

    return new NextResponse(null, {
      status: 204,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return routeErrorResponse(error);
  }
}
