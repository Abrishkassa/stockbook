import { NextResponse } from "next/server";
import { z } from "zod";
import type { InvoiceVoidResponse } from "@/lib/api/types";
import { ROLES } from "@/lib/roles";
import { authedFetch } from "@/lib/server/backend";
import { jsonError, routeErrorResponse } from "@/lib/server/route-errors";
import { requireSession } from "@/lib/server/session";
import { defaultStrings } from "@/lib/i18n/server";

const strings = defaultStrings();

const voidSchema = z.object({ reason: z.string() });

type InvoiceVoidContext = {
  params: Promise<{ id: string }>;
};

export async function POST(
  request: Request,
  context: InvoiceVoidContext,
): Promise<NextResponse> {
  try {
    const { token } = await requireSession([ROLES.owner], "api");
    const { id } = await context.params;
    if (!z.string().uuid().safeParse(id).success) {
      return jsonError(404, "invoice_not_found", "Invoice not found.");
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return jsonError(
        400,
        "validation_error",
        strings.errors.invalidRequest,
        "reason",
      );
    }

    const parsed = voidSchema.safeParse(body);
    const reason = parsed.success ? parsed.data.reason.trim() : "";
    if (!parsed.success || reason.length === 0 || reason.length > 500) {
      return jsonError(
        400,
        "validation_error",
        strings.invoice.voidReasonRequired,
        "reason",
      );
    }

    const result = await authedFetch<InvoiceVoidResponse>(
      `/api/invoices/${id}/void`,
      token,
      {
        method: "POST",
        body: JSON.stringify({ reason }),
      },
    );

    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return routeErrorResponse(error);
  }
}
