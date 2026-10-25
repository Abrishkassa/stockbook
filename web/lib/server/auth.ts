import { cache } from "react";
import type { LoginResponse, MeResponse } from "@/lib/api/types";
import { authedFetch, backendFetch } from "./backend";

export function login(
  email: string,
  password: string,
): Promise<LoginResponse> {
  return backendFetch<LoginResponse>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

/**
 * The layout and the page both call requireSession. React cache keeps that to one backend
 * request per browser request while still checking the session on every navigation.
 */
export const getMe = cache(async (token: string): Promise<MeResponse> => {
  return authedFetch<MeResponse>("/api/auth/me", token);
});
