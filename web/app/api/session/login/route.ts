import { NextResponse } from "next/server";
import { z } from "zod";
import { defaultStrings } from "@/lib/i18n/server";
import { login } from "@/lib/server/auth";
import { ApiRequestError } from "@/lib/server/backend";
import { setSessionCookie } from "@/lib/server/session";

const strings = defaultStrings();

const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, strings.login.emailRequired)
    .email(strings.login.emailInvalid),
  password: z.string().min(1, strings.login.passwordRequired),
});

const noStore = { "Cache-Control": "no-store" };

export async function POST(request: Request): Promise<NextResponse> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { code: "validation_error", message: strings.login.invalidRequest },
      { status: 400, headers: noStore },
    );
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const field =
      typeof issue.path[0] === "string" ? issue.path[0] : undefined;

    return NextResponse.json(
      { code: "validation_error", message: issue.message, field },
      { status: 400, headers: noStore },
    );
  }

  try {
    const result = await login(parsed.data.email, parsed.data.password);
    const response = NextResponse.json(
      {
        businessId: result.businessId,
        name: result.name,
        role: result.role,
        expiresAt: result.expiresAt,
      },
      { headers: noStore },
    );

    setSessionCookie(response, result.token, result.expiresAt);
    return response;
  } catch (error) {
    if (error instanceof ApiRequestError) {
      return NextResponse.json(
        { code: error.code, message: error.message, field: error.field },
        { status: error.status, headers: noStore },
      );
    }

    return NextResponse.json(
      { code: "backend_unavailable", message: strings.login.backendUnavailable },
      { status: 503, headers: noStore },
    );
  }
}
