import { describe, expect, it } from "vitest";
import type {
  CustomerSummary,
  ReceivingAccount,
} from "../lib/api/types";
import {
  activeAccountsForMethod,
  cleanReference,
  paymentMethodLabel,
  validateReceiptChoice,
} from "../lib/payment-methods";
import { emptyPaymentForm, validatePaymentValues } from "../lib/payments";
import { strings } from "../lib/strings";

const accounts: ReceivingAccount[] = [
  {
    id: "bank-active",
    name: "CBE Main",
    accountNumber: "1000",
    holderName: "Stockbook",
    type: "Bank",
    isActive: true,
  },
  {
    id: "bank-old",
    name: "CBE Old",
    accountNumber: "1001",
    holderName: null,
    type: "Bank",
    isActive: false,
  },
  {
    id: "mobile-active",
    name: "Telebirr",
    accountNumber: "0911",
    holderName: null,
    type: "MobileMoney",
    isActive: true,
  },
];

const customer: CustomerSummary = {
  id: "customer-1",
  name: "Abebe Construction",
  phone: "0911000000",
  creditLimit: 50000,
  balanceOwed: 11499,
  overdue: 0,
  customerCredit: 0,
  lastPaymentAt: null,
};

const messages = {
  method: strings.payments.newPayment.validation.method,
  account: strings.payments.newPayment.validation.account,
  reference: strings.payments.newPayment.validation.reference,
  referenceLength: strings.payments.newPayment.validation.referenceLength,
};

describe("payment methods and receiving accounts", () => {
  it("only offers active accounts of the matching type", () => {
    expect(activeAccountsForMethod(accounts, "BankTransfer")).toEqual([
      accounts[0],
    ]);
    expect(activeAccountsForMethod(accounts, "MobileMoney")).toEqual([
      accounts[2],
    ]);
    expect(activeAccountsForMethod(accounts, "Cash")).toEqual([]);
    expect(activeAccountsForMethod(accounts, "Cheque")).toEqual([]);
  });

  it("labels known methods and leaves unknown audit strings readable", () => {
    expect(paymentMethodLabel("BankTransfer")).toBe("Bank transfer");
    expect(paymentMethodLabel("Credit")).toBe("Credit");
    expect(paymentMethodLabel(null)).toBe(strings.payments.noReference);
    expect(cleanReference("  FT-9001 ")).toBe("FT-9001");
    expect(cleanReference("   ")).toBeNull();
  });

  it("requires an account and reference only for bank and mobile money", () => {
    expect(
      validateReceiptChoice("Cash", "", "", accounts, messages),
    ).toEqual([]);
    expect(
      validateReceiptChoice("BankTransfer", "", "", accounts, messages),
    ).toEqual([
      { field: "receivingAccountId", message: messages.account },
      { field: "reference", message: messages.reference },
    ]);
    expect(
      validateReceiptChoice(
        "MobileMoney",
        "bank-active",
        "REF",
        accounts,
        messages,
      ),
    ).toEqual([{ field: "receivingAccountId", message: messages.account }]);
    expect(
      validateReceiptChoice("BankTransfer", "bank-old", "REF", accounts, messages),
    ).toEqual([{ field: "receivingAccountId", message: messages.account }]);
  });

  it("rejects an overlong reference even for cash", () => {
    expect(
      validateReceiptChoice("Cash", "", "x".repeat(101), accounts, messages),
    ).toEqual([{ field: "reference", message: messages.referenceLength }]);
  });
});

describe("payment form validation", () => {
  it("accepts cash without an account and clears an empty reference", () => {
    const result = validatePaymentValues(
      { ...emptyPaymentForm(), customerId: customer.id, amount: "500.50" },
      [customer],
      accounts,
    );

    expect(result).toEqual({
      ok: true,
      data: {
        customerId: customer.id,
        amount: 500.5,
        method: "Cash",
        receivingAccountId: null,
        reference: null,
      },
    });
  });

  it("accepts an active bank account with a trimmed reference", () => {
    const result = validatePaymentValues(
      {
        ...emptyPaymentForm(),
        customerId: customer.id,
        amount: "1250",
        method: "BankTransfer",
        receivingAccountId: "bank-active",
        reference: "  FT-9001  ",
      },
      [customer],
      accounts,
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data).toMatchObject({
        method: "BankTransfer",
        receivingAccountId: "bank-active",
        reference: "FT-9001",
      });
      expect(result.data.receivingAccountId).toBe("bank-active");
    }
  });

  it("reports missing customer, bad amount and missing bank details once each", () => {
    const result = validatePaymentValues(
      { ...emptyPaymentForm(), amount: "0", method: "BankTransfer" },
      [customer],
      accounts,
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.map((issue) => issue.path).sort()).toEqual([
        "amount",
        "customerId",
        "receivingAccountId",
        "reference",
      ]);
    }
  });

  it("omits the account when a cheque is recorded", () => {
    const result = validatePaymentValues(
      {
        ...emptyPaymentForm(),
        customerId: customer.id,
        amount: "100",
        method: "Cheque",
        receivingAccountId: "bank-active",
        reference: "CHQ-1",
      },
      [customer],
      accounts,
    );

    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data.receivingAccountId).toBeNull();
  });
});
