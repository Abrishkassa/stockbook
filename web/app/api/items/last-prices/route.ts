import { NextResponse } from "next/server";
import { z } from "zod";
import type { LastPrice } from "@/lib/api/types";
import { OWNER_SALES } from "@/lib/roles";
import { authedFetch } from "@/lib/server/backend";
import { jsonError, routeErrorResponse } from "@/lib/server/route-errors";
import { requireSession } from "@/lib/server/session";

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const { token } = await requireSession(OWNER_SALES, "api");
    const customerId = new URL(request.url).searchParams.get("customerId");

    if (customerId && !z.string().uuid().safeParse(customerId).success) {
      return jsonError(
        400,
        "validation_error",
        "Choose a valid customer.",
        "customerId",
      );
    }

    const query = customerId
      ? `?customerId=${encodeURIComponent(customerId)}`
      : "";
    const result = await authedFetch<LastPrice[]>(
      `/api/items/last-prices${query}`,
      token,
    );

    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return routeErrorResponse(error);
  }
}
