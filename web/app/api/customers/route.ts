import { NextResponse } from "next/server";
import { z } from "zod";
import type { CustomerBasic } from "@/lib/api/types";
import { OWNER_SALES, ROLES } from "@/lib/roles";
import { MAX_CREDIT_LIMIT } from "@/lib/customers";
import { authedFetch } from "@/lib/server/backend";
import {
  jsonError,
  routeErrorResponse,
} from "@/lib/server/route-errors";
import { requireSession } from "@/lib/server/session";
import { strings } from "@/lib/strings";

const customerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, {
      message: strings.customers.newCustomer.validation.name,
    })
    .max(200, {
      message: strings.customers.newCustomer.validation.nameLength,
    }),
  phone: z
    .string()
    .trim()
    .max(50, {
      message: strings.customers.newCustomer.validation.phoneLength,
    })
    .nullish(),
  creditLimit: z
    .number()
    .finite()
    .min(0, {
      message: strings.customers.newCustomer.validation.creditLimit,
    })
    .max(MAX_CREDIT_LIMIT, {
      message: strings.customers.newCustomer.validation.creditLimit,
    })
    .nullish(),
});

export async function POST(request: Request): Promise<NextResponse> {
  try {
    // Page guards are convenience. This route is the browser's security boundary.
    const { token, user } = await requireSession(OWNER_SALES, "api");

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return jsonError(
        400,
        "validation_error",
        strings.customers.newCustomer.validation.name,
        "name",
      );
    }

    const parsed = customerSchema.safeParse(body);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return jsonError(
        400,
        "validation_error",
        issue.message,
        issue.path.length > 0 ? issue.path.join(".") : undefined,
      );
    }

    // The backend enforces this too; checking here keeps the error local and clear.
    if (parsed.data.creditLimit != null && user.role !== ROLES.owner) {
      return jsonError(
        403,
        "forbidden",
        strings.customers.newCustomer.validation.creditLimitOwner,
        "creditLimit",
      );
    }

    const result = await authedFetch<CustomerBasic>("/api/customers", token, {
      method: "POST",
      body: JSON.stringify({
        name: parsed.data.name,
        phone: parsed.data.phone || null,
        creditLimit: parsed.data.creditLimit ?? null,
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
