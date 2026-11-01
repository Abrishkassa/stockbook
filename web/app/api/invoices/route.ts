import { NextResponse } from "next/server";
import { z } from "zod";
import type { InvoiceCreateResponse } from "@/lib/api/types";
import {
  IDEMPOTENCY_HEADER,
  isValidIdempotencyKey,
} from "@/lib/idempotency";
import { OWNER_SALES } from "@/lib/roles";
import { defaultStrings } from "@/lib/i18n/server";
import { authedFetch } from "@/lib/server/backend";
import {
  jsonError,
  routeErrorResponse,
} from "@/lib/server/route-errors";
import { requireSession } from "@/lib/server/session";

const strings = defaultStrings();

const lineSchema = z.object({
  itemId: z.string().uuid(),
  unit: z.string().trim().min(1),
  quantity: z.number().finite().positive(),
  unitPrice: z.number().finite().min(0),
});

const invoiceSchema = z
  .object({
    type: z.enum(["Cash", "Credit"]),
    customerId: z.string().uuid().nullish(),
    paymentMethod: z
      .enum(["Cash", "BankTransfer", "MobileMoney"])
      .nullish(),
    receivingAccountId: z.string().uuid().nullish(),
    paymentReference: z.string().trim().max(100).nullish(),
    lines: z.array(lineSchema).min(1),
  })
  .superRefine((value, context) => {
    if (value.type === "Credit" && !value.customerId) {
      context.addIssue({
        code: "custom",
        message: strings.sale.validation.customerRequired,
        path: ["customerId"],
      });
      return;
    }

    if (value.type !== "Cash") return;
    const method = value.paymentMethod ?? "Cash";
    if (method === "Cash") {
      if (value.receivingAccountId) {
        context.addIssue({
          code: "custom",
          message: strings.sale.validation.receivingAccount,
          path: ["receivingAccountId"],
        });
      }
      return;
    }

    if (!value.receivingAccountId) {
      context.addIssue({
        code: "custom",
        message: strings.sale.validation.receivingAccount,
        path: ["receivingAccountId"],
      });
    }
    if (!value.paymentReference) {
      context.addIssue({
        code: "custom",
        message: strings.sale.validation.paymentReference,
        path: ["paymentReference"],
      });
    }
  });

export async function POST(request: Request): Promise<NextResponse> {
  try {
    // The page guard is convenience. This is the security boundary for the browser.
    const { token } = await requireSession(OWNER_SALES, "api");

    const idempotencyKey =
      request.headers.get(IDEMPOTENCY_HEADER)?.trim() ?? null;
    if (!isValidIdempotencyKey(idempotencyKey)) {
      return jsonError(
        400,
        "validation_error",
        strings.sale.validation.idempotency,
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
        strings.sale.validation.invalidRequest,
        "lines",
      );
    }

    const parsed = invoiceSchema.safeParse(body);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const field =
        issue.path.length > 0 ? issue.path.join(".") : undefined;
      return jsonError(400, "validation_error", issue.message, field);
    }

    const result = await authedFetch<InvoiceCreateResponse>(
      "/api/invoices",
      token,
      {
        method: "POST",
        headers: {
          [IDEMPOTENCY_HEADER]: idempotencyKey,
        },
        body: JSON.stringify({
          type: parsed.data.type,
          customerId:
            parsed.data.type === "Credit" ? parsed.data.customerId : null,
          ...(parsed.data.type === "Cash"
            ? {
                paymentMethod: parsed.data.paymentMethod ?? "Cash",
                receivingAccountId: parsed.data.receivingAccountId ?? null,
                paymentReference:
                  parsed.data.paymentReference?.trim() || null,
              }
            : {}),
          lines: parsed.data.lines,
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
