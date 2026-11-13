import { NextResponse } from "next/server";
import { z } from "zod";
import type { SetMovementCostResponse } from "@/lib/api/types";
import { OWNER_ACCOUNTANT } from "@/lib/roles";
import { authedFetch } from "@/lib/server/backend";
import { jsonError, routeErrorResponse } from "@/lib/server/route-errors";
import { requireSession } from "@/lib/server/session";
import { strings } from "@/lib/strings";

const bodySchema = z.object({
  unitCost: z.number().finite().min(0),
  unit: z.string().trim().min(1).max(50),
});

type MovementCostContext = {
  params: Promise<{ id: string }>;
};

export async function PATCH(
  request: Request,
  context: MovementCostContext,
): Promise<NextResponse> {
  try {
    const { token } = await requireSession(OWNER_ACCOUNTANT, "api");
    const { id } = await context.params;
    if (!z.string().uuid().safeParse(id).success) {
      return jsonError(404, "movement_not_found", strings.errors.itemNotFound);
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return jsonError(
        400,
        "validation_error",
        strings.pendingCosts.invalidCost,
        "unitCost",
      );
    }

    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(
        400,
        "validation_error",
        strings.pendingCosts.invalidCost,
        "unitCost",
      );
    }

    const result = await authedFetch<SetMovementCostResponse>(
      `/api/stock/movements/${id}/cost`,
      token,
      {
        method: "PATCH",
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
