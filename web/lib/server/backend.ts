import type { ApiError, InsufficientStockDetail } from "@/lib/api/types";
import { strings } from "@/lib/strings";
import { UnauthorizedError } from "./errors";

const API_BASE_URL = (
  process.env.API_BASE_URL ?? "http://localhost:5199"
).replace(/\/$/, "");

export class ApiRequestError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly field?: string | null,
    public readonly details?: InsufficientStockDetail[] | null,
  ) {
    super(message);
    this.name = "ApiRequestError";
  }
}

async function readApiError(response: Response): Promise<ApiError> {
  try {
    const body = (await response.json()) as Partial<ApiError>;
    if (typeof body.code === "string" && typeof body.message === "string") {
      return {
        code: body.code,
        message: body.message,
        field: body.field ?? null,
        details: Array.isArray(body.details) ? body.details : null,
      };
    }
  } catch {
    // The backend did not return JSON. Fall through to the generic message.
  }

  return {
    code: "request_failed",
    message: strings.errors.requestFailed,
  };
}

export async function backendFetch<T>(
  path: string,
  init: RequestInit = {},
  token?: string,
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");

  if (init.body !== undefined && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers,
      cache: "no-store",
    });
  } catch {
    throw new ApiRequestError(
      503,
      "backend_unavailable",
      strings.errors.backendUnavailable,
    );
  }

  if (!response.ok) {
    const error = await readApiError(response);
    throw new ApiRequestError(
      response.status,
      error.code,
      error.message,
      error.field,
      error.details,
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export async function authedFetch<T>(
  path: string,
  token: string,
  init: RequestInit = {},
): Promise<T> {
  try {
    return await backendFetch<T>(path, init, token);
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 401) {
      throw new UnauthorizedError();
    }
    throw error;
  }
}
