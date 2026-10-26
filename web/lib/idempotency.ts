/**
 * The Idempotency-Key lifecycle for create forms.
 *
 * A key is created when the form opens, reused on every retry (so a network failure after
 * the server committed cannot record the payment twice), and replaced only after a
 * successful save. A conflict is never auto-retried: the user must look at the ledger.
 */
export type IdempotencyKeyStore = { current: string | null };

export function createIdempotencyKey(): string {
  return crypto.randomUUID();
}

export function ensureIdempotencyKey(
  store: IdempotencyKeyStore,
  create: () => string = createIdempotencyKey,
): string {
  if (store.current === null || store.current.length === 0) {
    store.current = create();
  }
  return store.current;
}

export function rotateIdempotencyKey(
  store: IdempotencyKeyStore,
  create: () => string = createIdempotencyKey,
): string {
  store.current = create();
  return store.current;
}

export function isIdempotencyConflict(error: {
  code?: string | null;
}): boolean {
  return error.code === "idempotency_conflict";
}
