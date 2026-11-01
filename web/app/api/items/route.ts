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

export async function POST(request: Request): Promise<NextResponse> {
  try {
    // Page guards are convenience. This route is the browser's security boundary.
    const { token } = await requireSession(OWNER_WAREHOUSE, "api");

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

    const result = await authedFetch<ItemListItem>("/api/items", token, {
      method: "POST",
      body: JSON.stringify({
        name: parsed.data.name,
        sku: parsed.data.sku || null,
        baseUnit: parsed.data.baseUnit,
        reorderLevel: parsed.data.reorderLevel,
        conversions: parsed.data.sellingUnits,
      }),
    });

    return NextResponse.json(result, {
      status: 201,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return routeErrorResponse(error);
  }
}
