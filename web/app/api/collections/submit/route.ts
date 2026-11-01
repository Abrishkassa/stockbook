import { NextResponse } from "next/server";
import { z } from "zod";
import type { CollectionSubmission } from "@/lib/api/types";
import {
  IDEMPOTENCY_HEADER,
  isValidIdempotencyKey,
} from "@/lib/idempotency";
import { OWNER_SALES_ACCOUNTANT } from "@/lib/roles";
import { authedFetch } from "@/lib/server/backend";
import { jsonError, routeErrorResponse } from "@/lib/server/route-errors";
import { requireSession } from "@/lib/server/session";
import { defaultStrings } from "@/lib/i18n/server";

const strings = defaultStrings();

const submitSchema = z.object({
  declaredCash: z.number().finite().min(0),
  note: z.string().trim().max(500).nullish(),
});

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const { token } = await requireSession(OWNER_SALES_ACCOUNTANT, "api");

    const idempotencyKey =
      request.headers.get(IDEMPOTENCY_HEADER)?.trim() ?? null;
    if (!isValidIdempotencyKey(idempotencyKey)) {
      return jsonError(
        400,
        "validation_error",
        strings.sale.validation.idempotency,
        IDEMPOTENCY_HEADER,
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return jsonError(
        400,
        "validation_error",
        strings.collections.declaredRequired,
        "declaredCash",
      );
    }

    const parsed = submitSchema.safeParse(body);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return jsonError(
        400,
        "validation_error",
        issue.message,
        issue.path.length > 0 ? issue.path.join(".") : undefined,
      );
    }

    const result = await authedFetch<CollectionSubmission>(
      "/api/collections/submit",
      token,
      {
        method: "POST",
        headers: { [IDEMPOTENCY_HEADER]: idempotencyKey },
        body: JSON.stringify({
          declaredCash: parsed.data.declaredCash,
          note: parsed.data.note?.trim() || null,
        }),
      },
    );

    return NextResponse.json(result, {
      status: 201,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return routeErrorResponse(error);
  }
}
