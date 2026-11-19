import { NextResponse } from "next/server";
import { z } from "zod";
import type { BulkPriceResult } from "@/lib/api/types";
import { ROLES } from "@/lib/roles";
import { authedFetch } from "@/lib/server/backend";
import { jsonError, routeErrorResponse } from "@/lib/server/route-errors";
import { requireSession } from "@/lib/server/session";
import { strings } from "@/lib/strings";

const explicitPriceSchema = z.object({
  itemId: z.string().uuid(),
  unitName: z.string().trim().min(1).max(50),
  price: z.number().finite().min(0),
});

const explicitSchema = z.object({
  prices: z.array(explicitPriceSchema).min(1).max(500),
});

const percentSchema = z.object({
  itemIds: z.array(z.string().uuid()).min(1).max(500),
  percent: z.number().finite(),
});

const bodySchema = z.union([
  z.array(explicitPriceSchema).min(1).max(500),
  explicitSchema,
  percentSchema,
]);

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
        strings.prices.bulkError,
        "prices",
      );
    }

    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(
        400,
        "validation_error",
        strings.prices.bulkError,
        "prices",
      );
    }

    const result = await authedFetch<BulkPriceResult>("/api/prices/bulk", token, {
      method: "POST",
      body: JSON.stringify(parsed.data),
    });

    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return routeErrorResponse(error);
  }
}
