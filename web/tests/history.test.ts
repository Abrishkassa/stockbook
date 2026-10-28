import { describe, expect, it } from "vitest";
import type {
  InvoiceListItem,
  PaymentListItem,
} from "../lib/api/types";
import {
  buildHistoryPath,
  filterInvoicesByText,
  filterPaymentsByText,
  historyRangeError,
  isAddisDay,
  paymentMethodLabel,
  readHistoryFilters,
} from "../lib/history";

const invoice = (overrides: Partial<InvoiceListItem> = {}): InvoiceListItem => ({
  id: "invoice-1",
  number: "INV-2026-0007",
  issuedAt: "2026-10-26T10:00:00Z",
  type: "Credit",
  customerId: "customer-1",
  customerName: "Abebe Construction",
  dueDate: null,
  total: 1300,
  paymentMethod: null,
  receivingAccountId: null,
  receivingAccountName: null,
  paymentReference: null,
  voided: false,
  voidedAt: null,
  voidReason: null,
  createdByUserId: "user-1",
  createdByName: "Owner A",
  voidedByUserId: null,
  ...overrides,
});

const payment = (overrides: Partial<PaymentListItem> = {}): PaymentListItem => ({
  id: "payment-1",
  customerId: "customer-1",
  customerName: "Abebe Construction",
  amount: 500,
  method: "BankTransfer",
  receivingAccountId: null,
  receivingAccountName: null,
  receivedAt: "2026-10-26T10:00:00Z",
  reference: "CHQ-9001",
  voided: false,
  voidedAt: null,
  voidReason: null,
  createdByUserId: "user-1",
  createdByName: "Owner A",
  ...overrides,
});

describe("Addis history filters", () => {
  it("accepts real calendar days and rejects impossible ones", () => {
    expect(isAddisDay("2024-02-29")).toBe(true);
    expect(isAddisDay("2026-02-29")).toBe(false);
    expect(isAddisDay("2026-13-01")).toBe(false);
    expect(isAddisDay("2026-10-1")).toBe(false);
  });

  it("reads query params without shifting the Addis day", () => {
    expect(
      readHistoryFilters({
        from: "2026-10-01",
        to: "2026-10-27",
        customerId: "customer-1",
        q: "  INV-7  ",
      }),
    ).toEqual({
      from: "2026-10-01",
      to: "2026-10-27",
      customerId: "customer-1",
      q: "INV-7",
    });

    expect(
      readHistoryFilters({
        from: "not-a-day",
        to: ["2026-10-27", "2026-10-28"],
        q: ["one", "two"],
      }),
    ).toMatchObject({ from: "", to: "", q: "" });
  });

  it("builds the backend path with exact date strings", () => {
    expect(
      buildHistoryPath("/api/invoices", {
        from: "2026-09-01",
        to: "2026-09-30",
        customerId: "customer-1",
        q: "ignored-by-backend",
      }),
    ).toBe(
      "/api/invoices?limit=200&from=2026-09-01&to=2026-09-30&customerId=customer-1",
    );

    expect(
      buildHistoryPath(
        "/api/payments",
        { from: "", to: "", customerId: "", q: "" },
        50,
      ),
    ).toBe("/api/payments?limit=50");
  });

  it("rejects a reversed range", () => {
    expect(
      historyRangeError({
        from: "2026-10-27",
        to: "2026-10-01",
        customerId: "",
        q: "",
      }),
    ).toBe("from_after_to");
    expect(
      historyRangeError({
        from: "2026-10-01",
        to: "2026-10-27",
        customerId: "",
        q: "",
      }),
    ).toBeNull();
  });
});

describe("local number and reference search", () => {
  it("finds invoice numbers and customers without changing the list", () => {
    const invoices = [
      invoice(),
      invoice({ id: "invoice-2", number: "INV-2026-0008", customerName: "Bekele Shop" }),
    ];

    expect(filterInvoicesByText(invoices, "inv-2026-0008")).toHaveLength(1);
    expect(filterInvoicesByText(invoices, "bekele")[0]?.id).toBe("invoice-2");
    expect(filterInvoicesByText(invoices, "   ")).toEqual(invoices);
  });

  it("finds payment references, customers and method labels", () => {
    const payments = [
      payment(),
      payment({
        id: "payment-2",
        customerName: "Bekele Shop",
        reference: "MM-55",
        method: "MobileMoney",
      }),
    ];

    expect(filterPaymentsByText(payments, "chq-9001")).toHaveLength(1);
    expect(filterPaymentsByText(payments, "mobile money")[0]?.id).toBe(
      "payment-2",
    );
    expect(filterPaymentsByText(payments, "bekele")[0]?.id).toBe("payment-2");
  });

  it("labels every payment method", () => {
    expect(paymentMethodLabel("Cash")).toBe("Cash");
    expect(paymentMethodLabel("BankTransfer")).toBe("Bank transfer");
    expect(paymentMethodLabel("MobileMoney")).toBe("Mobile money");
    expect(paymentMethodLabel("Cheque")).toBe("Cheque");
  });
});
