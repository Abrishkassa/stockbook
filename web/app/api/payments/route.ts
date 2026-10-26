import { NextResponse } from "next/server";
import { z } from "zod";
import { CUSTOMER_LEDGER_ROLES } from "@/lib/roles";
import { createPayment } from "@/lib/server/payments";
import {
  backendFailure,
  jsonResponse,
  sessionFailure,
} from "@/lib/server/route-errors";
import { requireSession } from "@/lib/server/session";
import { strings } from "@/lib/strings";

const paymentSchema = z.object({
  customerId: z.string().uuid(),
  amount: z.number().finite().positive(),
  method: z.enum(["Cash", "BankTransfer", "MobileMoney", "Cheque"]),
  reference: z
    .string()
    .trim()
    .max(100, { message: strings.customers.payment.referenceTooLong })
    .optional()
    .nullable(),
});

const TWO_DECIMALS = /^\d+(\.\d{1,2})?$/;

/**
 * Server-side proxy for recording a payment. The Idempotency-Key is required here: the
 * form always has one, so a missing header is a UI bug we want to see, not a silent
 * duplicate risk. The backend also accepts an absent key, but we do not rely on that.
 */
export async function POST(request: Request): Promise<NextResponse> {
  let session;
  try {
    session = await requireSession(CUSTOMER_LEDGER_ROLES, "api");
  } catch (error) {
    const failure = sessionFailure(error);
    if (failure) return failure;
    throw error;
  }

  const idempotencyKey = request.headers.get("Idempotency-Key")?.trim() ?? "";
  if (idempotencyKey.length === 0) {
    return jsonResponse(
      {
        code: "validation_error",
        message: strings.customers.payment.keyMissing,
        field: "Idempotency-Key",
      },
      400,
    );
  }
  if (idempotencyKey.length > 100) {
    return jsonResponse(
      {
        code: "validation_error",
        message: strings.customers.payment.keyTooLong,
        field: "Idempotency-Key",
      },
      400,
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonResponse(
      {
        code: "validation_error",
        message: strings.customers.payment.invalidRequest,
      },
      400,
    );
  }

  const parsed = paymentSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return jsonResponse(
      {
        code: "validation_error",
        message: issue.message,
        field: typeof issue.path[0] === "string" ? issue.path[0] : undefined,
      },
      400,
    );
  }

  // The body carries a JSON number; reject anything that would round at the server.
  if (!TWO_DECIMALS.test(String(parsed.data.amount))) {
    return jsonResponse(
      {
        code: "validation_error",
        message: strings.customers.payment.amountInvalid,
        field: "amount",
      },
      400,
    );
  }

  try {
    const payment = await createPayment(session.token, idempotencyKey, {
      customerId: parsed.data.customerId,
      amount: parsed.data.amount,
      method: parsed.data.method,
      reference: parsed.data.reference ? parsed.data.reference : null,
    });

    return jsonResponse(payment, 201);
  } catch (error) {
    return backendFailure(error);
  }
}
