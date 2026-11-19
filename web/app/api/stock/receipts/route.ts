import { NextResponse } from "next/server";
import { z } from "zod";
import type { CreateReceiptResponse } from "@/lib/api/types";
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
import { strings } from "@/lib/strings";

const receiptLineSchema = z.object({
  itemId: z.string().uuid(),
  quantity: z.number().finite().positive(),
  unit: z.string().trim().min(1),
  unitCost: z.number().finite().min(0).nullish(),
  sellingPrice: z.number().finite().min(0).nullish(),
  updatePrice: z.boolean(),
});

const receiptSchema = z.object({
  supplierName: z.string().trim().max(200).nullish(),
  documentRef: z.string().trim().max(100).nullish(),
  lines: z.array(receiptLineSchema).min(1).max(100),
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

    const parsed = receiptSchema.safeParse(body);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return jsonError(
        400,
        "validation_error",
        issue.message,
        issue.path.length > 0 ? issue.path.join(".") : undefined,
      );
    }

    const owner = user.role === ROLES.owner;
    const result = await authedFetch<CreateReceiptResponse>(
      "/api/stock/receipts",
      token,
      {
        method: "POST",
        headers: { [IDEMPOTENCY_HEADER]: idempotencyKey },
        body: JSON.stringify({
          supplierName: parsed.data.supplierName?.trim() || null,
          documentRef: parsed.data.documentRef?.trim() || null,
          lines: parsed.data.lines.map((line) => ({
            itemId: line.itemId,
            quantity: line.quantity,
            unit: line.unit,
            // Cost and price columns never exist for Warehouse, so never forward them.
            ...(owner
              ? {
                  unitCost: line.unitCost ?? null,
                  sellingPrice: line.sellingPrice ?? null,
                  updatePrice: line.updatePrice,
                }
              : { updatePrice: false }),
          })),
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
