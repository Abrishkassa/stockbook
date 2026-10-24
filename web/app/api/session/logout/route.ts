import { NextResponse } from "next/server";
import { clearSessionCookie } from "@/lib/server/session";

/**
 * Logging out must work even when the token has already expired, so this route does not
 * require a valid session. It only removes the cookie and sends the browser to /login.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const response = NextResponse.redirect(new URL("/login", request.url), 303);
  clearSessionCookie(response);
  return response;
}
