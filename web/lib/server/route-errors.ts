import { NextResponse } from "next/server";
import type { InsufficientStockDetail } from "@/lib/api/types";
import { strings } from "@/lib/strings";
import { ApiRequestError } from "./backend";
import { ForbiddenError, UnauthorizedError } from "./errors";

const NO_STORE = { "Cache-Control": "no-store" };

export function jsonError(
  status: number,
  code: string,
  message: string,
  field?: string | null,
  details?: InsufficientStockDetail[] | null,
): NextResponse {
  return NextResponse.json(
    {
      code,
      message,
      field: field ?? null,
      ...(details ? { details } : {}),
    },
    { status, headers: NO_STORE },
  );
}

/** Translate the server-side guard and backend errors into the app's API error shape. */
export function routeErrorResponse(error: unknown): NextResponse {
  if (error instanceof UnauthorizedError) {
    return jsonError(
      401,
      "unauthorized",
      strings.errors.authenticationRequired,
    );
  }

  if (error instanceof ForbiddenError) {
    return jsonError(403, "forbidden", strings.forbidden.title);
  }

  if (error instanceof ApiRequestError) {
    return jsonError(
      error.status,
      error.code,
      error.message,
      error.field,
      error.details,
    );
  }

  return jsonError(
    503,
    "backend_unavailable",
    strings.errors.backendUnavailable,
  );
}
