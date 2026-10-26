import { NextResponse } from "next/server";
import { z } from "zod";
import { ROLES, CUSTOMER_CREATE_ROLES } from "@/lib/roles";
import { createCustomer } from "@/lib/server/customers";
import {
  backendFailure,
  jsonResponse,
  sessionFailure,
} from "@/lib/server/route-errors";
import { requireSession } from "@/lib/server/session";
import { strings } from "@/lib/strings";

const customerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, { message: strings.customers.newCustomer.nameRequired })
    .max(200, { message: strings.customers.newCustomer.nameTooLong }),
  phone: z
    .string()
    .trim()
    .max(40, { message: strings.customers.newCustomer.phoneTooLong })
    .optional()
    .nullable(),
  creditLimit: z.number().nonnegative().optional().nullable(),
});

/**
 * Server-side proxy for customer creation. The token stays in the httpOnly cookie.
 *
 * The backend only restricts the credit limit on PATCH, not on POST, so this handler is
 * the role guard for creation. A Sales user who sends one gets 403 instead of silently
 * ignoring the field. A backend fix is tracked in docs/ROADMAP.md.
 */
export async function POST(request: Request): Promise<NextResponse> {
  let session;
  try {
    session = await requireSession(CUSTOMER_CREATE_ROLES, "api");
  } catch (error) {
    const failure = sessionFailure(error);
    if (failure) return failure;
    throw error;
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonResponse(
      {
        code: "validation_error",
        message: strings.customers.newCustomer.invalidRequest,
      },
      400,
    );
  }

  const parsed = customerSchema.safeParse(body);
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

  if (
    session.user.role !== ROLES.owner &&
    parsed.data.creditLimit !== undefined &&
    parsed.data.creditLimit !== null
  ) {
    return jsonResponse(
      {
        code: "forbidden",
        message: strings.customers.newCustomer.creditLimitOwnerOnly,
        field: "creditLimit",
      },
      403,
    );
  }

  try {
    const customer = await createCustomer(session.token, {
      name: parsed.data.name,
      phone: parsed.data.phone ? parsed.data.phone : null,
      creditLimit: parsed.data.creditLimit ?? null,
    });

    return jsonResponse(customer, 201);
  } catch (error) {
    return backendFailure(error);
  }
}
