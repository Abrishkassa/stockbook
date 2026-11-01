import { NextResponse } from "next/server";
import { z } from "zod";
import {
  IDEMPOTENCY_HEADER,
  isValidIdempotencyKey,
} from "@/lib/idempotency";
import { OWNER_WAREHOUSE, ROLES } from "@/lib/roles";
import { authedFetch } from "@/lib/server/backend";
import {
  jsonError,
  routeErrorResponse,
} from "@/lib/server/route-errors";
import { requireSession } from "@/lib/server/session";
import { defaultStrings } from "@/lib/i18n/server";

const strings = defaultStrings();

const receiveSchema = z.object({
  itemId: z.string().uuid(),
  quantity: z.number().finite().positive(),
  unit: z.string().trim().min(1),
  supplierName: z.string().trim().max(200).nullish(),
  documentRef: z.string().trim().max(100).nullish(),
  unitCost: z.number().finite().min(0).nullish(),
  note: z.string().trim().max(500).nullable().optional(),
});

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const { token, user } = await requireSession(OWNER_WAREHOUSE, "api");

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
      body: JSON.stringify({
        itemId: parsed.data.itemId,
        quantity: parsed.data.quantity,
        unit: parsed.data.unit,
        supplierName: parsed.data.supplierName?.trim() || null,
        documentRef: parsed.data.documentRef?.trim() || null,
        note: parsed.data.note?.trim() || null,
        ...(user.role === ROLES.owner && parsed.data.unitCost !== null &&
        parsed.data.unitCost !== undefined
          ? { unitCost: parsed.data.unitCost }
          : {}),
      }),
    });

    return new NextResponse(null, {
      status: 204,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return routeErrorResponse(error);
  }
}
