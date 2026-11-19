import { NextResponse } from "next/server";
import { z } from "zod";
import type { PriceWriteResponse } from "@/lib/api/types";
import { ROLES } from "@/lib/roles";
import { authedFetch } from "@/lib/server/backend";
import { jsonError, routeErrorResponse } from "@/lib/server/route-errors";
import { requireSession } from "@/lib/server/session";
import { strings } from "@/lib/strings";

const priceEntrySchema = z.object({
  unitName: z.string().trim().min(1).max(50),
  price: z.number().finite().min(0),
});

const bodySchema = z.object({
  prices: z.array(priceEntrySchema).min(1).max(50),
});

type PriceItemContext = {
  params: Promise<{ itemId: string }>;
};

export async function PUT(
  request: Request,
  context: PriceItemContext,
): Promise<NextResponse> {
  try {
    const { token } = await requireSession([ROLES.owner], "api");
    const { itemId } = await context.params;
    if (!z.string().uuid().safeParse(itemId).success) {
      return jsonError(404, "item_not_found", strings.errors.itemNotFound);
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return jsonError(
        400,
        "validation_error",
        strings.prices.invalidPrice,
        "prices",
      );
    }

    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(
        400,
        "validation_error",
        strings.prices.invalidPrice,
        "prices",
      );
    }

    const result = await authedFetch<PriceWriteResponse>(
      `/api/prices/${itemId}`,
      token,
      {
        method: "PUT",
        body: JSON.stringify(parsed.data),
      },
    );

    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return routeErrorResponse(error);
  }
}
