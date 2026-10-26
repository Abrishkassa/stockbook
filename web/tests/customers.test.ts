import { describe, expect, it } from "vitest";
import {
  customerStatus,
  entryAmountLabel,
  exceedsBalance,
  filterCustomers,
  ledgerEntryLabel,
  newestFirst,
  parseCreditLimit,
  parseEtb,
  paymentErrorMessage,
  paymentMethodLabel,
  runningBalanceLabel,
} from "../lib/customers";

describe("parseEtb", () => {
  it("accepts thousands separators and two decimals", () => {
    const result = parseEtb("1,234.56");

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.parsed.cents).toBe(123456n);
    expect(result.parsed.amount).toBe(1234.56);
    expect(result.parsed.display).toBe("1,234.56 ETB");
  });

  it("treats a whole number and one decimal as exact cents", () => {
    const whole = parseEtb("12,000");
    const oneDecimal = parseEtb("1000.5");

    expect(whole.ok && whole.parsed.cents).toBe(1200000n);
    expect(oneDecimal.ok && oneDecimal.parsed.cents).toBe(100050n);
  });

  it("accepts the smallest payment", () => {
    const result = parseEtb("0.01");
    expect(result.ok && result.parsed.cents).toBe(1n);
  });

  it("trims surrounding spaces", () => {
    const result = parseEtb("  2,500.00 ");
    expect(result.ok && result.parsed.cents).toBe(250000n);
  });

  it.each([
    ["", "required"],
    ["   ", "required"],
    ["abc", "invalid"],
    ["1,00", "invalid"],
    ["12,34,567", "invalid"],
    ["1.234", "invalid"],
    ["-5", "invalid"],
    ["+5", "invalid"],
    ["1.", "invalid"],
    [".5", "invalid"],
    ["1 000", "invalid"],
  ])("rejects %s", (input) => {
    const result = parseEtb(input);
    expect(result.ok).toBe(false);
  });

  it("rejects zero", () => {
    const result = parseEtb("0.00");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toBe("Enter an amount greater than 0.");
  });

  it("rejects an amount above the single-payment ceiling", () => {
    const result = parseEtb("1,000,000,001");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toBe("That amount is too large.");
  });
});

describe("parseCreditLimit", () => {
  it("allows zero", () => {
    const result = parseCreditLimit("0");
    expect(result.ok && result.parsed.cents).toBe(0n);
  });

  it("still rejects a malformed amount", () => {
    expect(parseCreditLimit("1.234").ok).toBe(false);
  });
});

describe("exceedsBalance", () => {
  it("compares in exact cents", () => {
    expect(exceedsBalance(100050n, 1000.5)).toBe(false);
    expect(exceedsBalance(100051n, 1000.5)).toBe(true);
    expect(exceedsBalance(1n, 0)).toBe(true);
  });
});

describe("customerStatus", () => {
  it("puts overdue first even when the customer also has credit", () => {
    expect(
      customerStatus({ overdue: 1200, customerCredit: 500 }),
    ).toEqual({
      tone: "danger",
      label: "Overdue 1,200.00 ETB",
    });
  });

  it("labels a prepayment as credit", () => {
    expect(customerStatus({ overdue: 0, customerCredit: 500 })).toEqual({
      tone: "success",
      label: "Credit 500.00 ETB",
    });
  });

  it("says on time when nothing is late or prepaid", () => {
    expect(customerStatus({ overdue: 0, customerCredit: 0 })).toEqual({
      tone: "success",
      label: "On time",
    });
  });
});

describe("filterCustomers", () => {
  const customers = [
    { name: "Abebe Construction", phone: "+251911000000" },
    { name: "Hawassa Builders", phone: null },
  ];

  it("returns everyone for an empty query", () => {
    expect(filterCustomers(customers, "  ")).toHaveLength(2);
  });

  it("matches a name case-insensitively", () => {
    expect(filterCustomers(customers, "abebe")).toEqual([customers[0]]);
  });

  it("matches phone digits despite spaces and a country code", () => {
    expect(filterCustomers(customers, "911 000")).toEqual([customers[0]]);
  });

  it("returns nothing when there is no match", () => {
    expect(filterCustomers(customers, "zzz")).toEqual([]);
  });
});

describe("ledger display helpers", () => {
  it("uses plain words for entry types", () => {
    expect(ledgerEntryLabel("CreditInvoice")).toBe("Credit sale");
    expect(ledgerEntryLabel("CashInvoice")).toBe("Cash sale");
    expect(ledgerEntryLabel("Payment")).toBe("Payment");
  });

  it("keeps a payment amount negative", () => {
    expect(
      entryAmountLabel({
        date: "2026-10-26T09:00:00Z",
        type: "Payment",
        reference: "Cash",
        amount: -1000,
        balance: 0,
        affectsBalance: true,
      }),
    ).toBe("-1,000.00 ETB");
  });

  it("labels a negative running balance as credit, never a bare minus", () => {
    expect(runningBalanceLabel(-1000)).toBe("1,000.00 ETB credit");
    expect(runningBalanceLabel(1000)).toBe("1,000.00 ETB");
  });

  it("reverses the oldest-first API list", () => {
    const entries = [
      { type: "CreditInvoice" as const },
      { type: "Payment" as const },
    ];
    expect(
      newestFirst(
        entries.map((entry, index) => ({
          date: `2026-10-2${index}T09:00:00Z`,
          reference: String(index),
          amount: 1,
          balance: 1,
          affectsBalance: true,
          ...entry,
        })),
      ).map((entry) => entry.type),
    ).toEqual(["Payment", "CreditInvoice"]);
  });

  it("shows friendly payment method labels", () => {
    expect(paymentMethodLabel("BankTransfer")).toBe("Bank transfer");
    expect(paymentMethodLabel("MobileMoney")).toBe("Mobile money");
  });
});

describe("paymentErrorMessage", () => {
  it("uses the check-the-ledger copy for an idempotency conflict", () => {
    expect(
      paymentErrorMessage(
        "idempotency_conflict",
        "This Idempotency-Key was already used with a different request.",
      ),
    ).toBe(
      "A payment with these details may already have been saved. Check the ledger before trying again.",
    );
  });

  it("passes other server messages through unchanged", () => {
    expect(
      paymentErrorMessage("validation_error", "Amount must be at least 0.01 ETB."),
    ).toBe("Amount must be at least 0.01 ETB.");
  });
});
