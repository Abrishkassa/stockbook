import { describe, expect, it } from "vitest";
import {
  createIdempotencyKey,
  IDEMPOTENCY_KEY_MAX_LENGTH,
  isValidIdempotencyKey,
} from "../lib/idempotency";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

describe("createIdempotencyKey", () => {
  it("creates a fresh UUID for each new sale form", () => {
    const keys = Array.from({ length: 20 }, createIdempotencyKey);

    expect(keys.every((key) => UUID.test(key))).toBe(true);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("isValidIdempotencyKey", () => {
  it("accepts a non-empty key within the header limit", () => {
    expect(isValidIdempotencyKey(createIdempotencyKey())).toBe(true);
    expect(isValidIdempotencyKey("key-1")).toBe(true);
    expect(isValidIdempotencyKey("x".repeat(IDEMPOTENCY_KEY_MAX_LENGTH))).toBe(
      true,
    );
  });

  it("rejects missing, blank and overlong keys", () => {
    expect(isValidIdempotencyKey(null)).toBe(false);
    expect(isValidIdempotencyKey(undefined)).toBe(false);
    expect(isValidIdempotencyKey("")).toBe(false);
    expect(isValidIdempotencyKey("   ")).toBe(false);
    expect(
      isValidIdempotencyKey("x".repeat(IDEMPOTENCY_KEY_MAX_LENGTH + 1)),
    ).toBe(false);
  });
});
