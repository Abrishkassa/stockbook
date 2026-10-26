import { NextResponse } from "next/server";
import { strings } from "@/lib/strings";
import { ApiRequestError } from "./backend";
import { ForbiddenError, UnauthorizedError } from "./errors";

const noStore = { "Cache-Control": "no-store" };

/** requireSession("api") throws instead of redirecting; turn that into a JSON reply. */
export function sessionFailure(error: unknown): NextResponse | null {
  if (error instanceof UnauthorizedError) {
    return NextResponse.json(
      { code: "unauthorized", message: strings.errors.authenticationRequired },
      { status: 401, headers: noStore },
    );
  }

  if (error instanceof ForbiddenError) {
    return NextResponse.json(
      { code: "forbidden", message: strings.forbidden.title },
      { status: 403, headers: noStore },
    );
  }

  return null;
}

/** Keeps the backend's { code, message, field } shape and status for the form. */
export function backendFailure(error: unknown): NextResponse {
  if (error instanceof ApiRequestError) {
    return NextResponse.json(
      { code: error.code, message: error.message, field: error.field },
      { status: error.status, headers: noStore },
    );
  }

  return NextResponse.json(
    { code: "backend_unavailable", message: strings.errors.backendUnavailable },
    { status: 503, headers: noStore },
  );
}

export function jsonResponse(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: noStore });
}
