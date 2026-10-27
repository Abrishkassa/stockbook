export const IDEMPOTENCY_HEADER = "Idempotency-Key";
export const IDEMPOTENCY_KEY_MAX_LENGTH = 100;

export function createIdempotencyKey(): string {
  return crypto.randomUUID();
}

export function isValidIdempotencyKey(value: string | null | undefined): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= IDEMPOTENCY_KEY_MAX_LENGTH;
}
