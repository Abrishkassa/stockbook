import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { NextResponse } from "next/server";
import type { MeResponse, Role } from "@/lib/api/types";
import { isRole } from "@/lib/roles";
import { getMe } from "./auth";
import { ApiRequestError } from "./backend";
import { ForbiddenError, UnauthorizedError } from "./errors";

export const SESSION_COOKIE = "stockbook_session";

export type SessionUser = Omit<MeResponse, "role"> & { role: Role };
export type Session = { token: string; user: SessionUser };

type Mode = "page" | "api";
type FailureTarget = "login" | "expired" | "forbidden";

export async function getSessionToken(): Promise<string | null> {
  const store = await cookies();
  return store.get(SESSION_COOKIE)?.value ?? null;
}

function cookieOptions(expiresAt?: string) {
  const secure = process.env.NODE_ENV === "production";
  const base = {
    httpOnly: true,
    sameSite: "lax" as const,
    secure,
    path: "/",
  };

  if (!expiresAt) {
    return { ...base, maxAge: 0 };
  }

  const expires = new Date(expiresAt);
  const maxAge = Number.isNaN(expires.getTime())
    ? undefined
    : Math.max(0, Math.floor((expires.getTime() - Date.now()) / 1000));

  return { ...base, expires, maxAge };
}

export function setSessionCookie(
  response: NextResponse,
  token: string,
  expiresAt: string,
): void {
  response.cookies.set(SESSION_COOKIE, token, cookieOptions(expiresAt));
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE, "", cookieOptions());
}

function fail(
  error: Error,
  mode: Mode,
  target: FailureTarget,
): never {
  if (mode === "api") {
    throw error;
  }

  if (target === "login") {
    redirect("/login");
  }
  if (target === "expired") {
    redirect("/api/session/expired");
  }

  redirect("/forbidden");
}

/**
 * The single server-side session guard.
 *
 * Pages call it with the roles allowed on that page. It redirects to /login when there is
 * no cookie, to the expiring route when the backend rejects the token, and to /forbidden
 * when the role is valid but not allowed. Route handlers can pass "api" to receive typed
 * errors instead of redirects.
 */
export async function requireSession(
  allowedRoles: readonly Role[],
  mode: Mode = "page",
): Promise<Session> {
  const token = await getSessionToken();

  if (!token) {
    return fail(new UnauthorizedError(), mode, "login");
  }

  try {
    const user = await getMe(token);

    if (!user.isActive || !isRole(user.role)) {
      return fail(new UnauthorizedError(), mode, "expired");
    }
    if (!allowedRoles.includes(user.role)) {
      return fail(new ForbiddenError(), mode, "forbidden");
    }

    return {
      token,
      user: { ...user, role: user.role },
    };
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return fail(error, mode, "expired");
    }
    if (error instanceof ApiRequestError && error.status === 403) {
      return fail(new ForbiddenError(), mode, "forbidden");
    }
    throw error;
  }
}
