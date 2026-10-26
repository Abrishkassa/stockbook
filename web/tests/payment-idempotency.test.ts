import { describe, expect, it } from "vitest";
import {
  ensureIdempotencyKey,
  isIdempotencyConflict,
  rotateIdempotencyKey,
  type IdempotencyKeyStore,
} from "../lib/idempotency";

function counter() {
  let n = 0;
  return () => `key-${++n}`;
}

describe("idempotency key lifecycle", () => {
  it("creates one key when the form opens and reuses it on retry", () => {
    const create = counter();
    const store: IdempotencyKeyStore = { current: null };

    const opened = ensureIdempotencyKey(store, create);
    const firstRetry = ensureIdempotencyKey(store, create);
    const secondRetry = ensureIdempotencyKey(store, create);

    expect(opened).toBe("key-1");
    expect(firstRetry).toBe("key-1");
    expect(secondRetry).toBe("key-1");
  });

  it("keeps the same key after an idempotency conflict", () => {
    const create = counter();
    const store: IdempotencyKeyStore = { current: null };

    const opened = ensureIdempotencyKey(store, create);
    const conflict = isIdempotencyConflict({ code: "idempotency_conflict" });

    expect(conflict).toBe(true);

    // A conflict must not be retried with a fresh key, or the payment could be created twice.
    const afterConflict = ensureIdempotencyKey(store, create);
    expect(afterConflict).toBe(opened);
  });

  it("creates a new key only after a successful save", () => {
    const create = counter();
    const store: IdempotencyKeyStore = { current: null };

    const opened = ensureIdempotencyKey(store, create);
    rotateIdempotencyKey(store, create);
    const afterSuccess = ensureIdempotencyKey(store, create);

    expect(afterSuccess).toBe("key-2");
    expect(afterSuccess).not.toBe(opened);
  });

  it("does not treat other errors as a conflict", () => {
    expect(isIdempotencyConflict({ code: "validation_error" })).toBe(false);
    expect(isIdempotencyConflict({})).toBe(false);
    expect(isIdempotencyConflict({ code: null })).toBe(false);
  });
});
