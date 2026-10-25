import { NextResponse } from "next/server";
import { clearSessionCookie } from "@/lib/server/session";

/**
 * A backend 401 means the cookie is no longer useful. Clear it before sending the user
 * back to the login screen, so a stale token cannot cause a redirect loop.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const response = NextResponse.redirect(new URL("/login", request.url), 303);
  response.headers.set("Cache-Control", "no-store");
  clearSessionCookie(response);
  return response;
}
