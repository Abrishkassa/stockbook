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
import { strings } from "@/lib/strings";

const receiveSchema = z.object({
  itemId: z.string().uuid(),
  quantity: z.number().finite().positive(),
  unit: z.string().trim().min(1),
  note: z.string().trim().max(500).nullable().optional(),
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

    const parsed = receiveSchema.safeParse(body);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return jsonError(
        400,
        "validation_error",
        issue.message,
        issue.path.length > 0 ? issue.path.join(".") : undefined,
      );
    }

    await authedFetch<void>("/api/stock/receive", token, {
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
