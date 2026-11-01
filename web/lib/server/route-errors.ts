import { NextResponse } from "next/server";
import { defaultStrings } from "@/lib/i18n/server";
import { ApiRequestError } from "./backend";
import { ForbiddenError, UnauthorizedError } from "./errors";

const strings = defaultStrings();

const NO_STORE = { "Cache-Control": "no-store" };

export function jsonError(
  status: number,
  code: string,
  message: string,
  field?: string | null,
): NextResponse {
  return NextResponse.json(
    { code, message, field: field ?? null },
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
    return jsonError(error.status, error.code, error.message, error.field);
  }

  return jsonError(
    503,
    "backend_unavailable",
    strings.errors.backendUnavailable,
  );
}
