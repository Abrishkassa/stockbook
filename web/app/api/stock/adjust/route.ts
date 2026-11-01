import { NextResponse } from "next/server";
import { z } from "zod";
import {
  IDEMPOTENCY_HEADER,
  isValidIdempotencyKey,
} from "@/lib/idempotency";
import { OWNER_WAREHOUSE } from "@/lib/roles";
import { authedFetch } from "@/lib/server/backend";
import {
  jsonError,
  routeErrorResponse,
} from "@/lib/server/route-errors";
import { requireSession } from "@/lib/server/session";
import { defaultStrings } from "@/lib/i18n/server";

const strings = defaultStrings();

const adjustSchema = z.object({
  itemId: z.string().uuid(),
  quantity: z
    .number()
    .finite()
    .refine((value) => value !== 0, "Quantity cannot be zero."),
  unit: z.string().trim().min(1),
  reason: z.string().trim().min(1).max(500),
});

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const { token } = await requireSession(OWNER_WAREHOUSE, "api");

    const idempotencyKey =
      request.headers.get(IDEMPOTENCY_HEADER)?.trim() ?? null;
    if (!isValidIdempotencyKey(idempotencyKey)) {
      return jsonError(
        400,
        "validation_error",
        strings.stock.validation.idempotency,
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
        strings.stock.validation.invalidRequest,
      );
    }

    const parsed = adjustSchema.safeParse(body);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return jsonError(
        400,
        "validation_error",
        issue.message,
        issue.path.length > 0 ? issue.path.join(".") : undefined,
      );
    }

    await authedFetch<void>("/api/stock/adjust", token, {
      method: "POST",
      headers: { [IDEMPOTENCY_HEADER]: idempotencyKey },
      body: JSON.stringify(parsed.data),
    });

    return new NextResponse(null, {
      status: 204,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return routeErrorResponse(error);
  }
}
