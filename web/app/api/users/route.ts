import { NextResponse } from "next/server";
import { z } from "zod";
import type { UserSummary } from "@/lib/api/types";
import { isRole, ROLES } from "@/lib/roles";
import { authedFetch } from "@/lib/server/backend";
import { jsonError, routeErrorResponse } from "@/lib/server/route-errors";
import { requireSession } from "@/lib/server/session";
import { defaultStrings } from "@/lib/i18n/server";

const strings = defaultStrings();

const createUserSchema = z
  .object({
    email: z
      .string()
      .trim()
      .min(1, { message: strings.users.validation.emailRequired })
      .email({ message: strings.users.validation.emailInvalid }),
    displayName: z
      .string()
      .trim()
      .min(1, { message: strings.users.validation.nameRequired }),
    password: z
      .string()
      .min(1, { message: strings.users.validation.passwordRequired }),
    role: z.string(),
  })
  .superRefine((value, context) => {
    if (!isRole(value.role)) {
      context.addIssue({
        code: "custom",
        path: ["role"],
        message: strings.users.validation.roleInvalid,
      });
    }
  });

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const { token } = await requireSession([ROLES.owner], "api");

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return jsonError(
        400,
        "validation_error",
        strings.users.validation.invalidRequest,
      );
    }

    const parsed = createUserSchema.safeParse(body);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return jsonError(
        400,
        "validation_error",
        issue.message,
        issue.path.length > 0 ? issue.path.join(".") : undefined,
      );
    }

    const result = await authedFetch<UserSummary>("/api/users", token, {
      method: "POST",
      body: JSON.stringify(parsed.data),
    });

    return NextResponse.json(result, {
      status: 201,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return routeErrorResponse(error);
  }
}
