import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as voidInvoice } from "../app/api/invoices/[id]/void/route";
import { GET as getLastPrices } from "../app/api/items/last-prices/route";
import { POST as voidPayment } from "../app/api/payments/[id]/void/route";
import { PATCH as deactivateUser } from "../app/api/users/[id]/deactivate/route";
import { POST as resetPassword } from "../app/api/users/[id]/reset-password/route";
import { PATCH as changeUserRole } from "../app/api/users/[id]/role/route";
import { POST as createUser } from "../app/api/users/route";
import type { InvoiceVoidResponse, PaymentVoidResponse } from "../lib/api/types";
import { OWNER_ACCOUNTANT, OWNER_SALES, ROLES } from "../lib/roles";
import { ApiRequestError } from "../lib/server/backend";
import { UnauthorizedError } from "../lib/server/errors";
import { strings } from "../lib/strings";

const mocks = vi.hoisted(() => ({
  requireSession: vi.fn(),
  authedFetch: vi.fn(),
}));

vi.mock("@/lib/server/session", () => ({
  requireSession: mocks.requireSession,
}));

vi.mock("@/lib/server/backend", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../lib/server/backend")>();
  return { ...actual, authedFetch: mocks.authedFetch };
});

const USER_ID = "44444444-4444-4444-8444-444444444444";
const INVOICE_ID = "33333333-3333-4333-8333-333333333333";
const PAYMENT_ID = "55555555-5555-4555-8555-555555555555";
const CUSTOMER_ID = "22222222-2222-4222-8222-222222222222";

function jsonRequest(
  url: string,
  body: unknown,
  method = "POST",
  rawBody?: string,
): Request {
  return new Request(`http://localhost${url}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: rawBody ?? JSON.stringify(body),
  });
}

function context(id: string) {
  return { params: Promise.resolve({ id }) };
}

const voidedInvoice: InvoiceVoidResponse = {
  id: INVOICE_ID,
  number: "INV-2026-0007",
  type: "Credit",
  total: 1300,
  voided: true,
  voidedAt: "2026-10-27T10:00:00Z",
  voidReason: "Wrong customer",
  voidedByUserId: USER_ID,
  voidedByName: "Owner A",
  createdByUserId: USER_ID,
  createdByName: "Owner A",
};

const voidedPayment: PaymentVoidResponse = {
  id: PAYMENT_ID,
  customerId: CUSTOMER_ID,
  amount: 500,
  method: "Cash",
  receivingAccountId: null,
  receivingAccountName: null,
  receivedAt: "2026-10-26T10:00:00Z",
  reference: null,
  voided: true,
  voidedAt: "2026-10-27T10:00:00Z",
  voidReason: "Cash never arrived",
  voidedByUserId: USER_ID,
  createdByUserId: USER_ID,
  createdByName: "Owner A",
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireSession.mockResolvedValue({
    token: "token-1",
    user: { id: USER_ID },
  });
});

describe("GET /api/items/last-prices", () => {
  it("guards with Owner/Sales and forwards the selected customer", async () => {
    mocks.authedFetch.mockResolvedValueOnce([]);

    const response = await getLastPrices(
      new Request(
        `http://localhost/api/items/last-prices?customerId=${CUSTOMER_ID}`,
      ),
    );

    expect(response.status).toBe(200);
    expect(mocks.requireSession).toHaveBeenCalledWith(OWNER_SALES, "api");
    expect(mocks.authedFetch).toHaveBeenCalledWith(
      `/api/items/last-prices?customerId=${CUSTOMER_ID}`,
      "token-1",
    );
  });

  it("rejects an invalid customer id before calling the backend", async () => {
    const response = await getLastPrices(
      new Request("http://localhost/api/items/last-prices?customerId=nope"),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      field: "customerId",
    });
    expect(mocks.authedFetch).not.toHaveBeenCalled();
  });

  it("returns 401 before reading the query when the session is rejected", async () => {
    mocks.requireSession.mockRejectedValueOnce(new UnauthorizedError());

    const response = await getLastPrices(
      new Request("http://localhost/api/items/last-prices"),
    );

    expect(response.status).toBe(401);
    expect(mocks.authedFetch).not.toHaveBeenCalled();
  });
});

describe("invoice void route", () => {
  it("guards with Owner and forwards the trimmed reason", async () => {
    mocks.authedFetch.mockResolvedValueOnce(voidedInvoice);

    const response = await voidInvoice(
      jsonRequest(`/api/invoices/${INVOICE_ID}/void`, {
        reason: "  Wrong customer  ",
      }),
      context(INVOICE_ID),
    );

    expect(response.status).toBe(200);
    expect(mocks.requireSession).toHaveBeenCalledWith(
      [ROLES.owner],
      "api",
    );
    const [path, token, init] = mocks.authedFetch.mock.calls[0];
    expect(path).toBe(`/api/invoices/${INVOICE_ID}/void`);
    expect(token).toBe("token-1");
    expect(JSON.parse(init.body)).toEqual({ reason: "Wrong customer" });
    await expect(response.json()).resolves.toMatchObject({
      voided: true,
      voidedByName: "Owner A",
    });
  });

  it("rejects a blank or overlong reason", async () => {
    const blank = await voidInvoice(
      jsonRequest(`/api/invoices/${INVOICE_ID}/void`, { reason: "   " }),
      context(INVOICE_ID),
    );
    expect(blank.status).toBe(400);
    await expect(blank.json()).resolves.toMatchObject({
      message: strings.invoice.voidReasonRequired,
      field: "reason",
    });

    const long = await voidInvoice(
      jsonRequest(`/api/invoices/${INVOICE_ID}/void`, {
        reason: "x".repeat(501),
      }),
      context(INVOICE_ID),
    );
    expect(long.status).toBe(400);
    expect(mocks.authedFetch).not.toHaveBeenCalled();
  });

  it("returns 404 for an invalid invoice id", async () => {
    const response = await voidInvoice(
      jsonRequest("/api/invoices/nope/void", { reason: "Wrong" }),
      context("nope"),
    );

    expect(response.status).toBe(404);
    expect(mocks.authedFetch).not.toHaveBeenCalled();
  });

  it("passes an already-voided conflict through unchanged", async () => {
    mocks.authedFetch.mockRejectedValueOnce(
      new ApiRequestError(
        409,
        "already_voided",
        "This invoice is already voided.",
      ),
    );

    const response = await voidInvoice(
      jsonRequest(`/api/invoices/${INVOICE_ID}/void`, {
        reason: "Again",
      }),
      context(INVOICE_ID),
    );

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({
      code: "already_voided",
    });
  });
});

describe("payment void route", () => {
  it("guards with Owner/Accountant and forwards the reason", async () => {
    mocks.authedFetch.mockResolvedValueOnce(voidedPayment);

    const response = await voidPayment(
      jsonRequest(`/api/payments/${PAYMENT_ID}/void`, {
        reason: "Cash never arrived",
      }),
      context(PAYMENT_ID),
    );

    expect(response.status).toBe(200);
    expect(mocks.requireSession).toHaveBeenCalledWith(
      OWNER_ACCOUNTANT,
      "api",
    );
    expect(mocks.authedFetch).toHaveBeenCalledWith(
      `/api/payments/${PAYMENT_ID}/void`,
      "token-1",
      {
        method: "POST",
        body: JSON.stringify({ reason: "Cash never arrived" }),
      },
    );
  });
});

describe("user admin routes", () => {
  const newUser = {
    email: "meron@test.local",
    displayName: "Meron Bekele",
    password: "Temporary1!",
    role: "Sales",
  };

  it("guards create with Owner and returns a created user", async () => {
    mocks.authedFetch.mockResolvedValueOnce({
      id: USER_ID,
      email: newUser.email,
      displayName: newUser.displayName,
      role: "Sales",
      isActive: true,
    });

    const response = await createUser(jsonRequest("/api/users", newUser));

    expect(response.status).toBe(201);
    expect(mocks.requireSession).toHaveBeenCalledWith(
      [ROLES.owner],
      "api",
    );
    expect(mocks.authedFetch).toHaveBeenCalledWith("/api/users", "token-1", {
      method: "POST",
      body: JSON.stringify(newUser),
    });
  });

  it("rejects a bad email or unlisted role without calling the backend", async () => {
    const badEmail = await createUser(
      jsonRequest("/api/users", { ...newUser, email: "nope" }),
    );
    expect(badEmail.status).toBe(400);
    await expect(badEmail.json()).resolves.toMatchObject({
      field: "email",
      message: strings.users.validation.emailInvalid,
    });

    const badRole = await createUser(
      jsonRequest("/api/users", { ...newUser, role: "Admin" }),
    );
    expect(badRole.status).toBe(400);
    await expect(badRole.json()).resolves.toMatchObject({
      field: "role",
      message: strings.users.validation.roleInvalid,
    });
    expect(mocks.authedFetch).not.toHaveBeenCalled();
  });

  it("forwards a role change and returns 204", async () => {
    mocks.authedFetch.mockResolvedValueOnce(undefined);

    const response = await changeUserRole(
      jsonRequest(`/api/users/${USER_ID}/role`, { role: "Accountant" }, "PATCH"),
      context(USER_ID),
    );

    expect(response.status).toBe(204);
    expect(mocks.authedFetch).toHaveBeenCalledWith(
      `/api/users/${USER_ID}/role`,
      "token-1",
      {
        method: "PATCH",
        body: JSON.stringify({ role: "Accountant" }),
      },
    );
  });

  it("deactivates a user and returns 204", async () => {
    mocks.authedFetch.mockResolvedValueOnce(undefined);

    const response = await deactivateUser(
      new Request(`http://localhost/api/users/${USER_ID}/deactivate`, {
        method: "PATCH",
      }),
      context(USER_ID),
    );

    expect(response.status).toBe(204);
    expect(mocks.authedFetch).toHaveBeenCalledWith(
      `/api/users/${USER_ID}/deactivate`,
      "token-1",
      { method: "PATCH" },
    );
  });

  it("resets a password and rejects an empty one", async () => {
    mocks.authedFetch.mockResolvedValueOnce(undefined);
    const response = await resetPassword(
      jsonRequest(`/api/users/${USER_ID}/reset-password`, {
        newPassword: "Another1!",
      }),
      context(USER_ID),
    );
    expect(response.status).toBe(204);
    expect(mocks.authedFetch).toHaveBeenCalledWith(
      `/api/users/${USER_ID}/reset-password`,
      "token-1",
      {
        method: "POST",
        body: JSON.stringify({ newPassword: "Another1!" }),
      },
    );

    const empty = await resetPassword(
      jsonRequest(`/api/users/${USER_ID}/reset-password`, {
        newPassword: "",
      }),
      context(USER_ID),
    );
    expect(empty.status).toBe(400);
  });
});
