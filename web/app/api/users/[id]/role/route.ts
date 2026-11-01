import { NextResponse } from "next/server";
import { z } from "zod";
import { isRole, ROLES } from "@/lib/roles";
import { authedFetch } from "@/lib/server/backend";
import { jsonError, routeErrorResponse } from "@/lib/server/route-errors";
import { requireSession } from "@/lib/server/session";
import { defaultStrings } from "@/lib/i18n/server";

const strings = defaultStrings();

const roleSchema = z.object({ role: z.string() });

type UserRouteContext = {
  params: Promise<{ id: string }>;
};

export async function PATCH(
  request: Request,
  context: UserRouteContext,
): Promise<NextResponse> {
  try {
    const { token } = await requireSession([ROLES.owner], "api");
    const { id } = await context.params;
    if (!z.string().uuid().safeParse(id).success) {
      return jsonError(404, "user_not_found", "User not found.");
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return jsonError(
        400,
        "validation_error",
        strings.users.validation.invalidRequest,
        "role",
      );
    }

    const parsed = roleSchema.safeParse(body);
    if (!parsed.success || !isRole(parsed.data.role)) {
      return jsonError(
        400,
        "validation_error",
        strings.users.validation.roleInvalid,
        "role",
      );
    }

    await authedFetch<void>(`/api/users/${id}/role`, token, {
      method: "PATCH",
      body: JSON.stringify({ role: parsed.data.role }),
    });

    return new NextResponse(null, {
      status: 204,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return routeErrorResponse(error);
  }
}
