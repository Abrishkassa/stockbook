import { NextResponse } from "next/server";
import { z } from "zod";
import type { ReceivingAccount } from "@/lib/api/types";
import { ROLES } from "@/lib/roles";
import { authedFetch } from "@/lib/server/backend";
import { jsonError, routeErrorResponse } from "@/lib/server/route-errors";
import { requireSession } from "@/lib/server/session";
import { defaultStrings } from "@/lib/i18n/server";

const strings = defaultStrings();

const accountSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, { message: strings.accounts.validation.name })
    .max(200, { message: strings.accounts.validation.nameLength }),
  accountNumber: z
    .string()
    .trim()
    .min(1, { message: strings.accounts.validation.accountNumber })
    .max(100, {
      message: strings.accounts.validation.accountNumberLength,
    }),
  holderName: z
    .string()
    .trim()
    .max(200, { message: strings.accounts.validation.holderLength })
    .nullish(),
  type: z.enum(["Bank", "MobileMoney"], {
    message: strings.accounts.validation.type,
  }),
});

type AccountRouteContext = {
  params: Promise<{ id: string }>;
};

export async function PATCH(
  request: Request,
  context: AccountRouteContext,
): Promise<NextResponse> {
  try {
    const { token } = await requireSession([ROLES.owner], "api");
    const { id } = await context.params;
    if (!z.string().uuid().safeParse(id).success) {
      return jsonError(404, "receiving_account_not_found", "Account not found.");
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return jsonError(
        400,
        "validation_error",
        strings.accounts.validation.name,
        "name",
      );
    }

    const parsed = accountSchema.safeParse(body);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return jsonError(
        400,
        "validation_error",
        issue.message,
        issue.path.length > 0 ? issue.path.join(".") : undefined,
      );
    }

    const result = await authedFetch<ReceivingAccount>(
      `/api/accounts/${id}`,
      token,
      {
        method: "PATCH",
        body: JSON.stringify({
          ...parsed.data,
          holderName: parsed.data.holderName || null,
        }),
      },
    );

    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return routeErrorResponse(error);
  }
}
