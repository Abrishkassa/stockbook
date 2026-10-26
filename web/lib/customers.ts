import type {
  CustomerSummary,
  LedgerEntry,
  LedgerEntryType,
  PaymentMethod,
} from "@/lib/api/types";
import { etbToCents, formatEtb, formatEtbAmount } from "@/lib/money";
import { isIdempotencyConflict } from "@/lib/idempotency";
import { strings } from "@/lib/strings";

/** The four methods the API parses. Send `value`; show `label`. */
export const PAYMENT_METHODS = [
  { value: "Cash", label: "Cash" },
  { value: "BankTransfer", label: "Bank transfer" },
  { value: "MobileMoney", label: "Mobile money" },
  { value: "Cheque", label: "Cheque" },
] as const satisfies readonly { value: PaymentMethod; label: string }[];

/**
 * Accepts digits with optional thousands separators and at most two decimals.
 * Rejects signs, spaces, a trailing dot and more than two decimals, so the same
 * string cannot mean two different amounts.
 */
const AMOUNT_PATTERN = /^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?$/;

/** 1,000,000,000.00 ETB is far beyond a distributor's single payment. */
const MAX_CENTS = 100_000_000_000n;

export type ParsedEtb = {
  /** Exact value used for validation; never a float. */
  cents: bigint;
  /** JSON number for the request body, built from the exact decimal string. */
  amount: number;
  /** Ready-to-display value, e.g. "1,000.00 ETB". */
  display: string;
};

export type ParseEtbResult =
  | { ok: true; parsed: ParsedEtb }
  | { ok: false; message: string };

export function parseEtb(input: string): ParseEtbResult {
  return parseAmount(input, false);
}

/** Credit limits may be zero; payment amounts may not. */
export function parseCreditLimit(input: string): ParseEtbResult {
  return parseAmount(input, true);
}

function parseAmount(input: string, allowZero: boolean): ParseEtbResult {
  const raw = input.trim();

  if (raw.length === 0) {
    return { ok: false, message: strings.customers.payment.amountRequired };
  }

  if (!AMOUNT_PATTERN.test(raw)) {
    return { ok: false, message: strings.customers.payment.amountInvalid };
  }

  const [whole, fraction = ""] = raw.replaceAll(",", "").split(".");
  const paddedFraction = fraction.padEnd(2, "0");
  const cents = BigInt(whole) * 100n + BigInt(paddedFraction);

  if (!allowZero && cents <= 0n) {
    return { ok: false, message: strings.customers.payment.amountPositive };
  }
  if (cents > MAX_CENTS) {
    return { ok: false, message: strings.customers.payment.amountTooLarge };
  }

  // Build the request number from the decimal string, not from float arithmetic.
  const decimal = `${whole}.${paddedFraction}`;
  return {
    ok: true,
    parsed: {
      cents,
      amount: Number(decimal),
      display: formatEtb(decimal),
    },
  };
}

export function exceedsBalance(amountCents: bigint, balance: number): boolean {
  return amountCents > etbToCents(balance);
}

export type CustomerStatus = {
  tone: "danger" | "success";
  label: string;
};

/**
 * Owner-facing status. Overdue wins over credit: late money needs attention even if the
 * customer has also prepaid. Color is never the only signal; the label always says it.
 */
export function customerStatus(
  customer: Pick<CustomerSummary, "overdue" | "customerCredit">,
): CustomerStatus {
  if (customer.overdue > 0) {
    return {
      tone: "danger",
      label: strings.customers.overduePill(formatEtb(customer.overdue)),
    };
  }
  if (customer.customerCredit > 0) {
    return {
      tone: "success",
      label: strings.customers.creditPill(formatEtb(customer.customerCredit)),
    };
  }
  return { tone: "success", label: strings.customers.onTime };
}

/** Filters the already-loaded list; searching never calls the backend. */
export function filterCustomers<T extends { name: string; phone: string | null }>(
  customers: readonly T[],
  query: string,
): T[] {
  const needle = query.trim().toLowerCase();
  if (needle.length === 0) return [...customers];

  const needleDigits = needle.replace(/\D/g, "");

  return customers.filter((customer) => {
    const nameMatches = customer.name.toLowerCase().includes(needle);
    const phone = customer.phone ?? "";
    const phoneMatches =
      phone.toLowerCase().includes(needle) ||
      (needleDigits.length > 0 &&
        phone.replace(/\D/g, "").includes(needleDigits));

    return nameMatches || phoneMatches;
  });
}

export function ledgerEntryLabel(type: LedgerEntryType): string {
  switch (type) {
    case "CreditInvoice":
      return strings.customers.ledger.creditSale;
    case "CashInvoice":
      return strings.customers.ledger.cashSale;
    case "Payment":
      return strings.customers.ledger.payment;
  }
}

export function paymentMethodLabel(method: PaymentMethod): string {
  return (
    PAYMENT_METHODS.find((option) => option.value === method)?.label ?? method
  );
}

/** The API sends statements oldest first; an owner reads the newest line first. */
export function newestFirst(entries: readonly LedgerEntry[]): LedgerEntry[] {
  return [...entries].reverse();
}

/**
 * A negative running balance means the customer has prepaid. Never show a bare minus:
 * the owner reads it as "credit".
 */
export function runningBalanceLabel(balance: number): string {
  return balance < 0
    ? strings.customers.ledger.balanceCredit(
        formatEtbAmount(Math.abs(balance)),
      )
    : formatEtb(balance);
}

export function entryAmountLabel(entry: LedgerEntry): string {
  return formatEtb(entry.amount);
}

/**
 * A conflict means the same key was already used with different details, or the original
 * request is still in flight. The user must check the ledger; the form never retries.
 */
export function paymentErrorMessage(
  code: string | null,
  serverMessage: string,
): string {
  return isIdempotencyConflict({ code })
    ? strings.customers.payment.idempotencyConflict
    : serverMessage;
}
