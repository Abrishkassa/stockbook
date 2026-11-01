import { NextResponse } from "next/server";
import { z } from "zod";
import { ROLES } from "@/lib/roles";
import { authedFetch } from "@/lib/server/backend";
import { jsonError, routeErrorResponse } from "@/lib/server/route-errors";
import { requireSession } from "@/lib/server/session";
import { defaultStrings } from "@/lib/i18n/server";

const strings = defaultStrings();

const resetSchema = z.object({
  newPassword: z
    .string()
    .min(1, { message: strings.users.validation.newPasswordRequired }),
});

type UserRouteContext = {
  params: Promise<{ id: string }>;
};

export async function POST(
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
        "newPassword",
      );
    }

    const parsed = resetSchema.safeParse(body);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return jsonError(
        400,
        "validation_error",
        issue.message,
        issue.path.length > 0 ? issue.path.join(".") : undefined,
      );
    }

    await authedFetch<void>(
      `/api/users/${id}/reset-password`,
      token,
      {
        method: "POST",
        body: JSON.stringify({ newPassword: parsed.data.newPassword }),
      },
    );

    return new NextResponse(null, {
      status: 204,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return routeErrorResponse(error);
  }
}
