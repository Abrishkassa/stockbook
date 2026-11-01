import { NextResponse } from "next/server";
import { LOCALE_COOKIE } from "@/lib/i18n";
import { parseLocaleBody } from "@/lib/i18n/lang-route";

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

/**
 * The language preference is not account data: it lives in a cookie so a login page
 * can switch before a session exists. No auth check is needed or wanted here.
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { code: "invalid_locale", message: "Choose English or Amharic." },
      { status: 400 },
    );
  }

  const locale = parseLocaleBody(body);
  if (!locale) {
    return NextResponse.json(
      { code: "invalid_locale", message: "Choose English or Amharic." },
      { status: 400 },
    );
  }

  const response = NextResponse.json({ locale });
  response.cookies.set({
    name: LOCALE_COOKIE,
    value: locale,
    maxAge: ONE_YEAR_SECONDS,
    path: "/",
    sameSite: "lax",
    httpOnly: false,
  });
  return response;
}
