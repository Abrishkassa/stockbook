import { NextResponse } from "next/server";
import { z } from "zod";
import type { ItemListItem } from "@/lib/api/types";
import { OWNER_WAREHOUSE } from "@/lib/roles";
import { authedFetch } from "@/lib/server/backend";
import {
  jsonError,
  routeErrorResponse,
} from "@/lib/server/route-errors";
import { requireSession } from "@/lib/server/session";
import { defaultStrings } from "@/lib/i18n/server";

const strings = defaultStrings();

const sellingUnitSchema = z.object({
  unitName: z.string().trim().min(1).max(50),
  factorToBase: z.number().finite().positive(),
});

const itemSchema = z.object({
  name: z.string().trim().min(1).max(200),
  sku: z.string().trim().max(100).nullable().optional(),
  baseUnit: z.string().trim().min(1).max(50),
  reorderLevel: z.number().finite().min(0),
  sellingUnits: z.array(sellingUnitSchema).max(20),
});

type ItemRouteContext = {
  params: Promise<{ id: string }>;
};

export async function PATCH(
  request: Request,
  context: ItemRouteContext,
): Promise<NextResponse> {
  try {
    const { token } = await requireSession(OWNER_WAREHOUSE, "api");
    const { id } = await context.params;
    if (!z.string().uuid().safeParse(id).success) {
      return jsonError(404, "item_not_found", "Item not found.");
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return jsonError(
        400,
        "validation_error",
        strings.stock.itemForm.validation.invalidRequest,
      );
    }

    const parsed = itemSchema.safeParse(body);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return jsonError(
        400,
        "validation_error",
        issue.message,
        issue.path.length > 0 ? issue.path.join(".") : undefined,
      );
    }

    const result = await authedFetch<ItemListItem>(`/api/items/${id}`, token, {
      method: "PATCH",
      body: JSON.stringify({
        name: parsed.data.name,
        // An empty string clears the code. The backend treats null as unchanged.
        sku: parsed.data.sku,
        baseUnit: parsed.data.baseUnit,
        reorderLevel: parsed.data.reorderLevel,
        sellingUnits: parsed.data.sellingUnits,
      }),
    });

    return NextResponse.json(result, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return routeErrorResponse(error);
  }
}
