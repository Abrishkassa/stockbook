import type { Strings } from "./types";

/**
 * Every backend code the web app knows about, mapped to the dictionary key that
 * shows a localized sentence. An unknown code falls back to the backend message.
 */
export const ERROR_STRING_KEYS = {
  unauthorized: "errors.codes.unauthorized",
  forbidden: "errors.codes.forbidden",
  invalid_credentials: "errors.codes.invalid_credentials",
  validation_error: "errors.codes.validation_error",
  not_found: "errors.codes.not_found",
  item_not_found: "errors.codes.item_not_found",
  customer_not_found: "errors.codes.customer_not_found",
  invoice_not_found: "errors.codes.invoice_not_found",
  payment_not_found: "errors.codes.payment_not_found",
  collection_not_found: "errors.codes.collection_not_found",
  user_not_found: "errors.codes.user_not_found",
  already_voided: "errors.codes.already_voided",
  insufficient_stock: "errors.codes.insufficient_stock",
  idempotency_conflict: "errors.codes.idempotency_conflict",
  base_unit_locked: "errors.codes.base_unit_locked",
  receiving_account_required: "errors.codes.receiving_account_required",
  receiving_account_inactive: "errors.codes.receiving_account_inactive",
  receiving_account_not_found: "errors.codes.receiving_account_not_found",
  invalid_unit: "errors.codes.invalid_unit",
  unknown_payment_method: "errors.codes.unknown_payment_method",
  unknown_movement_type: "errors.codes.unknown_movement_type",
  unknown_account_type: "errors.codes.unknown_account_type",
  unknown_invoice_type: "errors.codes.unknown_invoice_type",
  invoice_number_conflict: "errors.codes.invoice_number_conflict",
  email_taken: "errors.codes.email_taken",
  invalid_role: "errors.codes.invalid_role",
  cannot_change_own_role: "errors.codes.cannot_change_own_role",
  cannot_deactivate_self: "errors.codes.cannot_deactivate_self",
  last_owner: "errors.codes.last_owner",
  empty_submission: "errors.codes.empty_submission",
  collection_changed: "errors.codes.collection_changed",
  password_reset_failed: "errors.codes.password_reset_failed",
  user_create_failed: "errors.codes.user_create_failed",
  user_deactivate_failed: "errors.codes.user_deactivate_failed",
  user_role_failed: "errors.codes.user_role_failed",
  user_security_stamp_failed: "errors.codes.user_security_stamp_failed",
  unexpected_error: "errors.codes.unexpected_error",
  request_failed: "errors.codes.request_failed",
  backend_unavailable: "errors.codes.backend_unavailable",
} as const;

export type KnownErrorCode = keyof typeof ERROR_STRING_KEYS;

export function errorCodeKey(code: string | null | undefined): string | null {
  if (!code) return null;
  return ERROR_STRING_KEYS[code as KnownErrorCode] ?? null;
}

function readPath(source: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((value, part) => {
    if (typeof value !== "object" || value === null) return undefined;
    return (value as Record<string, unknown>)[part];
  }, source);
}

/** Localized error text when the code is known; otherwise the backend message. */
export function localizedErrorMessage(
  strings: Strings,
  code: string | null | undefined,
  fallback: string,
): string {
  const key = errorCodeKey(code);
  if (!key) return fallback;
  const text = readPath(strings, key);
  return typeof text === "string" ? text : fallback;
}
