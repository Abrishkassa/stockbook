import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import InvoicePage from "../app/(app)/invoices/[id]/page";
import SalePage from "../app/(app)/sale/page";
import type { InvoiceDetail } from "../lib/api/types";
import { OWNER_SALES, OWNER_SALES_ACCOUNTANT } from "../lib/roles";
import { ApiRequestError } from "../lib/server/backend";
import { UnauthorizedError } from "../lib/server/errors";

const mocks = vi.hoisted(() => ({
  requireSession: vi.fn(),
  getItems: vi.fn(),
  getCustomers: vi.fn(),
  getAccounts: vi.fn(),
  getLastPrices: vi.fn(),
  getInvoice: vi.fn(),
  notFound: vi.fn(),
}));

vi.mock("@/lib/server/session", () => ({
  requireSession: mocks.requireSession,
}));

vi.mock("@/lib/server/items", () => ({
  getItems: mocks.getItems,
  getLastPrices: mocks.getLastPrices,
}));

vi.mock("@/lib/server/customers", () => ({
  getCustomers: mocks.getCustomers,
}));

vi.mock("@/lib/server/accounts", () => ({
  getAccounts: mocks.getAccounts,
}));

vi.mock("@/lib/server/invoices", () => ({
  getInvoice: mocks.getInvoice,
}));

vi.mock("next/navigation", () => ({
  notFound: mocks.notFound,
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
  }),
}));

const invoice: InvoiceDetail = {
  id: "invoice-1",
  number: "INV-0001",
  type: "Credit",
  customerId: "customer-1",
  customerName: "Abebe Construction",
  issuedAt: "2026-10-26T10:00:00Z",
  dueDate: null,
  total: 1300,
  paymentMethod: null,
  receivingAccountId: null,
  receivingAccountName: null,
  paymentReference: null,
  voided: false,
  voidedAt: null,
  voidReason: null,
  voidedByUserId: null,
  voidedByName: null,
  createdByUserId: "user-1",
  createdByName: "Dev Owner",
  lines: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireSession.mockResolvedValue({
    token: "token-1",
    user: { id: "user-1" },
  });
  mocks.getItems.mockResolvedValue([]);
  mocks.getCustomers.mockResolvedValue([]);
  mocks.getAccounts.mockResolvedValue([]);
  mocks.getLastPrices.mockResolvedValue([]);
  mocks.getInvoice.mockResolvedValue(invoice);
  mocks.notFound.mockImplementation(() => {
    throw new Error("NEXT_NOT_FOUND");
  });
});

describe("sale page guard", () => {
  it("allows only Owner and Sales", async () => {
    await SalePage();

    expect(mocks.requireSession).toHaveBeenCalledWith(OWNER_SALES);
    expect(mocks.getItems).toHaveBeenCalledWith("token-1");
    expect(mocks.getCustomers).toHaveBeenCalledWith("token-1");
    expect(mocks.getAccounts).toHaveBeenCalledWith("token-1");
    expect(mocks.getLastPrices).toHaveBeenCalledWith("token-1");
  });

  it("stops before loading data when the session is rejected", async () => {
    mocks.requireSession.mockRejectedValueOnce(new Error("forbidden"));

    await expect(SalePage()).rejects.toThrow("forbidden");
    expect(mocks.getItems).not.toHaveBeenCalled();
    expect(mocks.getCustomers).not.toHaveBeenCalled();
    expect(mocks.getLastPrices).not.toHaveBeenCalled();
  });

  it("still opens the sale when the last-price suggestion fails", async () => {
    mocks.getLastPrices.mockRejectedValueOnce(new Error("lookup failed"));

    const element = (await SalePage()) as ReactElement<{
      initialLastPrices: unknown[];
    }>;

    expect(element.props.initialLastPrices).toEqual([]);
  });
});

describe("invoice page guard", () => {
  it("allows Owner, Sales and Accountant", async () => {
    await InvoicePage({ params: Promise.resolve({ id: invoice.id }) });

    expect(mocks.requireSession).toHaveBeenCalledWith(
      OWNER_SALES_ACCOUNTANT,
    );
    expect(mocks.getInvoice).toHaveBeenCalledWith("token-1", invoice.id);
  });

  it("shows not found for a missing invoice", async () => {
    mocks.getInvoice.mockRejectedValueOnce(
      new ApiRequestError(404, "not_found", "Invoice not found."),
    );

    await expect(
      InvoicePage({ params: Promise.resolve({ id: "missing" }) }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.notFound).toHaveBeenCalled();
  });

  it("clears an expired session instead of rendering", async () => {
    mocks.getInvoice.mockRejectedValueOnce(new UnauthorizedError());

    await expect(
      InvoicePage({ params: Promise.resolve({ id: invoice.id }) }),
    ).rejects.toThrow("NEXT_REDIRECT:/api/session/expired");
  });
});
