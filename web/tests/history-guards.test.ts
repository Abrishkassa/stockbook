import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CustomerLedgerPage from "../app/(app)/customers/[id]/page";
import CustomersPage from "../app/(app)/customers/page";
import InvoicesPage from "../app/(app)/invoices/page";
import PaymentsPage from "../app/(app)/payments/page";
import UsersSettingsPage from "../app/(app)/settings/users/page";
import type {
  CustomerLedger,
  CustomerSummary,
  InvoiceListItem,
  PaymentListItem,
  UserSummary,
} from "../lib/api/types";
import {
  OWNER_ACCOUNTANT,
  OWNER_SALES_ACCOUNTANT,
  ROLES,
} from "../lib/roles";
import { ApiRequestError } from "../lib/server/backend";
import { UnauthorizedError } from "../lib/server/errors";

const mocks = vi.hoisted(() => ({
  requireSession: vi.fn(),
  getInvoiceHistory: vi.fn(),
  getPayments: vi.fn(),
  getCustomers: vi.fn(),
  getCustomerLedger: vi.fn(),
  getUsers: vi.fn(),
  notFound: vi.fn(),
}));

vi.mock("@/lib/server/session", () => ({
  requireSession: mocks.requireSession,
}));

vi.mock("@/lib/server/invoices", () => ({
  getInvoiceHistory: mocks.getInvoiceHistory,
}));

vi.mock("@/lib/server/payments", () => ({
  getPayments: mocks.getPayments,
}));

vi.mock("@/lib/server/customers", () => ({
  getCustomers: mocks.getCustomers,
  getCustomerLedger: mocks.getCustomerLedger,
}));

vi.mock("@/lib/server/users", () => ({
  getUsers: mocks.getUsers,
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

const CUSTOMER_ID = "22222222-2222-4222-8222-222222222222";
const INVOICE_ID = "33333333-3333-4333-8333-333333333333";
const USER_ID = "44444444-4444-4444-8444-444444444444";

const customer: CustomerSummary = {
  id: CUSTOMER_ID,
  name: "Abebe Construction",
  phone: "0911000000",
  creditLimit: 50000,
  balanceOwed: 11499,
  overdue: 0,
  customerCredit: 0,
  lastPaymentAt: null,
};

const invoice: InvoiceListItem = {
  id: INVOICE_ID,
  number: "INV-2026-0007",
  issuedAt: "2026-10-26T10:00:00Z",
  type: "Credit",
  customerId: CUSTOMER_ID,
  customerName: customer.name,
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
  createdByUserId: USER_ID,
  createdByName: "Owner A",
};

const payment: PaymentListItem = {
  id: "55555555-5555-4555-8555-555555555555",
  customerId: CUSTOMER_ID,
  customerName: customer.name,
  amount: 500,
  method: "Cash",
  receivingAccountId: null,
  receivingAccountName: null,
  receivedAt: "2026-10-26T10:00:00Z",
  reference: null,
  voided: false,
  voidedAt: null,
  voidReason: null,
  createdByUserId: USER_ID,
  createdByName: "Owner A",
};

const ledger: CustomerLedger = {
  customer: {
    id: CUSTOMER_ID,
    name: customer.name,
    phone: customer.phone,
    creditLimit: customer.creditLimit,
  },
  asOf: "2026-10-27T12:00:00Z",
  balance: 0,
  customerCredit: 0,
  aging: {
    days0To30: 0,
    days31To60: 0,
    days61To90: 0,
    over90: 0,
    total: 0,
    overdue: 0,
  },
  entries: [],
};

const user: UserSummary = {
  id: USER_ID,
  email: "owner@test.local",
  displayName: "Owner A",
  role: ROLES.owner,
  isActive: true,
};

function ownerSession() {
  return {
    token: "token-1",
    user: { id: USER_ID, role: ROLES.owner },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireSession.mockResolvedValue(ownerSession());
  mocks.getInvoiceHistory.mockResolvedValue([invoice]);
  mocks.getPayments.mockResolvedValue([payment]);
  mocks.getCustomers.mockResolvedValue([customer]);
  mocks.getCustomerLedger.mockResolvedValue(ledger);
  mocks.getUsers.mockResolvedValue([user]);
  mocks.notFound.mockImplementation(() => {
    throw new Error("NEXT_NOT_FOUND");
  });
});

describe("invoice history page", () => {
  it("allows Owner/Sales/Accountant and keeps Addis days in the query", async () => {
    const element = (await InvoicesPage({
      searchParams: Promise.resolve({
        from: "2026-10-01",
        to: "2026-10-27",
        customerId: CUSTOMER_ID,
        q: "INV-7",
      }),
    })) as ReactElement<{ filters: { from: string; q: string } }>;

    expect(mocks.requireSession).toHaveBeenCalledWith(
      OWNER_SALES_ACCOUNTANT,
    );
    expect(mocks.getInvoiceHistory).toHaveBeenCalledWith("token-1", {
      from: "2026-10-01",
      to: "2026-10-27",
      customerId: CUSTOMER_ID,
      q: "INV-7",
    });
    expect(element.props.filters.from).toBe("2026-10-01");
  });

  it("does not call the backend for a reversed range", async () => {
    const element = (await InvoicesPage({
      searchParams: Promise.resolve({
        from: "2026-10-27",
        to: "2026-10-01",
      }),
    })) as ReactElement<{ rangeError: string | null }>;

    expect(mocks.getInvoiceHistory).not.toHaveBeenCalled();
    expect(element.props.rangeError).toBe(
      "The start date must be on or before the end date.",
    );
  });

  it("stops before loading data when the session is rejected", async () => {
    mocks.requireSession.mockRejectedValueOnce(new Error("forbidden"));

    await expect(
      InvoicesPage({ searchParams: Promise.resolve({}) }),
    ).rejects.toThrow("forbidden");
    expect(mocks.getInvoiceHistory).not.toHaveBeenCalled();
  });
});

describe("payment history page", () => {
  it("allows Owner/Accountant and loads the filtered list", async () => {
    await PaymentsPage({
      searchParams: Promise.resolve({
        from: "2026-10-01",
        to: "2026-10-27",
        q: "CHQ",
      }),
    });

    expect(mocks.requireSession).toHaveBeenCalledWith(OWNER_ACCOUNTANT);
    expect(mocks.getPayments).toHaveBeenCalledWith("token-1", {
      from: "2026-10-01",
      to: "2026-10-27",
      customerId: "",
      q: "CHQ",
    });
  });

  it("does not call the backend for a reversed range", async () => {
    const element = (await PaymentsPage({
      searchParams: Promise.resolve({
        from: "2026-10-27",
        to: "2026-10-01",
      }),
    })) as ReactElement<{ rangeError: string | null }>;

    expect(mocks.getPayments).not.toHaveBeenCalled();
    expect(element.props.rangeError).toBeTruthy();
  });
});

describe("customer pages", () => {
  it("shows ledger links only to Owner and Accountant", async () => {
    const owner = (await CustomersPage()) as ReactElement<{
      canOpenLedger: boolean;
    }>;
    expect(owner.props.canOpenLedger).toBe(true);
    expect(mocks.requireSession).toHaveBeenCalledWith(
      OWNER_SALES_ACCOUNTANT,
    );

    mocks.requireSession.mockResolvedValueOnce({
      token: "token-1",
      user: { id: USER_ID, role: ROLES.sales },
    });
    const sales = (await CustomersPage()) as ReactElement<{
      canOpenLedger: boolean;
    }>;
    expect(sales.props.canOpenLedger).toBe(false);
  });

  it("loads a ledger only for Owner/Accountant", async () => {
    await CustomerLedgerPage({ params: Promise.resolve({ id: CUSTOMER_ID }) });

    expect(mocks.requireSession).toHaveBeenCalledWith(OWNER_ACCOUNTANT);
    expect(mocks.getCustomerLedger).toHaveBeenCalledWith(
      "token-1",
      CUSTOMER_ID,
    );
  });

  it("shows not found for a missing customer ledger", async () => {
    mocks.getCustomerLedger.mockRejectedValueOnce(
      new ApiRequestError(404, "customer_not_found", "Customer not found."),
    );

    await expect(
      CustomerLedgerPage({ params: Promise.resolve({ id: "missing" }) }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.notFound).toHaveBeenCalled();
  });

  it("clears an expired session instead of rendering", async () => {
    mocks.getCustomerLedger.mockRejectedValueOnce(new UnauthorizedError());

    await expect(
      CustomerLedgerPage({ params: Promise.resolve({ id: CUSTOMER_ID }) }),
    ).rejects.toThrow("NEXT_REDIRECT:/api/session/expired");
  });
});

describe("user settings page", () => {
  it("allows only the Owner and passes the current user to the manager", async () => {
    const element = (await UsersSettingsPage()) as ReactElement<{
      currentUserId: string;
    }>;

    expect(mocks.requireSession).toHaveBeenCalledWith([ROLES.owner]);
    expect(mocks.getUsers).toHaveBeenCalledWith("token-1");
    expect(element.props.currentUserId).toBe(USER_ID);
  });
});
