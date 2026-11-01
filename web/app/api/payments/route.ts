import { NextResponse } from "next/server";
import { z } from "zod";
import type { PaymentCreateResponse } from "@/lib/api/types";
import {
  IDEMPOTENCY_HEADER,
  isValidIdempotencyKey,
} from "@/lib/idempotency";
import { OWNER_SALES_ACCOUNTANT } from "@/lib/roles";
import { authedFetch } from "@/lib/server/backend";
import { jsonError, routeErrorResponse } from "@/lib/server/route-errors";
import { requireSession } from "@/lib/server/session";
import { defaultStrings } from "@/lib/i18n/server";

const strings = defaultStrings();

const paymentSchema = z
  .object({
    customerId: z.string().uuid(),
    amount: z.number().finite().min(0.01),
    method: z.enum(["Cash", "BankTransfer", "MobileMoney", "Cheque"]),
    receivingAccountId: z.string().uuid().nullish(),
    reference: z.string().trim().max(100).nullish(),
    date: z.string().datetime().nullish(),
  })
  .superRefine((value, context) => {
    const needsAccount =
      value.method === "BankTransfer" || value.method === "MobileMoney";
    if (needsAccount) {
      if (!value.receivingAccountId) {
        context.addIssue({
          code: "custom",
          message: strings.payments.newPayment.validation.account,
          path: ["receivingAccountId"],
        });
      }
      if (!value.reference) {
        context.addIssue({
          code: "custom",
          message: strings.payments.newPayment.validation.reference,
          path: ["reference"],
        });
      }
    } else if (value.receivingAccountId) {
      context.addIssue({
        code: "custom",
        message: strings.payments.newPayment.validation.account,
        path: ["receivingAccountId"],
      });
    }
  });

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const { token } = await requireSession(OWNER_SALES_ACCOUNTANT, "api");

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
        strings.payments.newPayment.validation.amount,
        "amount",
      );
    }

    const parsed = paymentSchema.safeParse(body);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return jsonError(
        400,
        "validation_error",
        issue.message,
        issue.path.length > 0 ? issue.path.join(".") : undefined,
      );
    }

    const result = await authedFetch<PaymentCreateResponse>(
      "/api/payments",
      token,
      {
        method: "POST",
        headers: { [IDEMPOTENCY_HEADER]: idempotencyKey },
        body: JSON.stringify({
          customerId: parsed.data.customerId,
          amount: parsed.data.amount,
          method: parsed.data.method,
          receivingAccountId: parsed.data.receivingAccountId ?? null,
          reference: parsed.data.reference?.trim() || null,
          date: parsed.data.date ?? null,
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
