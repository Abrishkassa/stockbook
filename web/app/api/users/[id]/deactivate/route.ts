import { NextResponse } from "next/server";
import { z } from "zod";
import { ROLES } from "@/lib/roles";
import { authedFetch } from "@/lib/server/backend";
import { jsonError, routeErrorResponse } from "@/lib/server/route-errors";
import { requireSession } from "@/lib/server/session";

type UserRouteContext = {
  params: Promise<{ id: string }>;
};

export async function PATCH(
  _request: Request,
  context: UserRouteContext,
): Promise<NextResponse> {
  try {
    const { token } = await requireSession([ROLES.owner], "api");
    const { id } = await context.params;
    if (!z.string().uuid().safeParse(id).success) {
      return jsonError(404, "user_not_found", "User not found.");
    }

    await authedFetch<void>(`/api/users/${id}/deactivate`, token, {
      method: "PATCH",
    });

    return new NextResponse(null, {
      status: 204,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return routeErrorResponse(error);
  }
}
