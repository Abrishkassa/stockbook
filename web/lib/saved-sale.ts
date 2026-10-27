import type { InvoiceWarning } from "@/lib/api/types";

export const LAST_SALE_STORAGE_KEY = "stockbook:last-sale";

export type LastSaleNotice = {
  invoiceId: string;
  warnings: InvoiceWarning[];
  /** Base units for the warned items, so the banner can label the server's quantities. */
  baseUnits: Record<string, string>;
};

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function writeLastSaleNotice(
  storage: StorageLike,
  notice: LastSaleNotice,
): void {
  storage.setItem(LAST_SALE_STORAGE_KEY, JSON.stringify(notice));
}

/**
 * The invoice GET response does not include stock warnings. The POST response is the only
 * place they exist, so the sale form hands them to the detail page once through
 * sessionStorage. Reading removes the entry, which makes the banner a true one-shot.
 */
export function readLastSaleNotice(
  storage: StorageLike,
  invoiceId: string,
): LastSaleNotice | null {
  const raw = storage.getItem(LAST_SALE_STORAGE_KEY);
  if (!raw) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    storage.removeItem(LAST_SALE_STORAGE_KEY);
    return null;
  }

  if (!isLastSaleNotice(parsed) || parsed.invoiceId !== invoiceId) {
    return null;
  }

  storage.removeItem(LAST_SALE_STORAGE_KEY);
  return parsed;
}

function isLastSaleNotice(value: unknown): value is LastSaleNotice {
  if (!value || typeof value !== "object") return false;
  const notice = value as Partial<LastSaleNotice>;
  return (
    typeof notice.invoiceId === "string" &&
    Array.isArray(notice.warnings) &&
    notice.warnings.every(isInvoiceWarning) &&
    Boolean(notice.baseUnits) &&
    typeof notice.baseUnits === "object"
  );
}

function isInvoiceWarning(value: unknown): value is InvoiceWarning {
  if (!value || typeof value !== "object") return false;
  const warning = value as Partial<InvoiceWarning>;
  return (
    warning.code === "insufficient_stock" &&
    typeof warning.itemId === "string" &&
    typeof warning.name === "string" &&
    typeof warning.requested === "number" &&
    typeof warning.available === "number" &&
    typeof warning.resultingBalance === "number"
  );
}
