import { NextResponse } from "next/server";
import { z } from "zod";
import type { CollectionConfirmResponse } from "@/lib/api/types";
import { OWNER_ACCOUNTANT } from "@/lib/roles";
import { authedFetch } from "@/lib/server/backend";
import { jsonError, routeErrorResponse } from "@/lib/server/route-errors";
import { requireSession } from "@/lib/server/session";

type CollectionRouteContext = {
  params: Promise<{ id: string }>;
};

export async function POST(
  _request: Request,
  context: CollectionRouteContext,
): Promise<NextResponse> {
  try {
    const { token } = await requireSession(OWNER_ACCOUNTANT, "api");
    const { id } = await context.params;
    if (!z.string().uuid().safeParse(id).success) {
      return jsonError(
        404,
        "collection_not_found",
        "Collection submission not found.",
      );
    }

    const result = await authedFetch<CollectionConfirmResponse>(
      `/api/collections/${id}/confirm`,
      token,
      { method: "POST" },
    );

    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return routeErrorResponse(error);
  }
}
