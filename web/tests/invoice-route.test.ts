import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "../app/api/invoices/route";
import { IDEMPOTENCY_HEADER } from "../lib/idempotency";
import { OWNER_SALES } from "../lib/roles";
import { ApiRequestError } from "../lib/server/backend";
import { ForbiddenError, UnauthorizedError } from "../lib/server/errors";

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

const ITEM_ID = "11111111-1111-4111-8111-111111111111";
const CUSTOMER_ID = "22222222-2222-4222-8222-222222222222";

const creditBody = {
  type: "Credit",
  customerId: CUSTOMER_ID,
  lines: [{ itemId: ITEM_ID, unit: "bag", quantity: 2, unitPrice: 650 }],
};

const created = {
  id: "33333333-3333-4333-8333-333333333333",
  number: "INV-0001",
  type: "Credit",
  total: 1300,
  createdByUserId: "44444444-4444-4444-8444-444444444444",
  createdByName: "Dev Owner",
  voided: false,
};

function request(
  body: unknown,
  key: string | null = "key-1",
  rawBody?: string,
): Request {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (key !== null) headers.set(IDEMPOTENCY_HEADER, key);
  return new Request("http://localhost/api/invoices", {
    method: "POST",
    headers,
    body: rawBody ?? JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireSession.mockResolvedValue({
    token: "token-1",
    user: { id: "user-1" },
  });
});

describe("POST /api/invoices", () => {
  it("guards with the Owner/Sales roles before reading the body", async () => {
    mocks.requireSession.mockRejectedValueOnce(new UnauthorizedError());

    const response = await POST(request(creditBody));

    expect(response.status).toBe(401);
    expect(mocks.requireSession).toHaveBeenCalledWith(OWNER_SALES, "api");
    expect(mocks.authedFetch).not.toHaveBeenCalled();
  });

  it("returns 403 for a role that cannot sell", async () => {
    mocks.requireSession.mockRejectedValueOnce(new ForbiddenError());

    const response = await POST(request(creditBody));

    expect(response.status).toBe(403);
    expect(mocks.authedFetch).not.toHaveBeenCalled();
  });

  it("rejects a missing or overlong Idempotency-Key", async () => {
    const missing = await POST(request(creditBody, null));
    expect(missing.status).toBe(400);
    await expect(missing.json()).resolves.toMatchObject({
      field: IDEMPOTENCY_HEADER,
    });

    const overlong = await POST(request(creditBody, "x".repeat(101)));
    expect(overlong.status).toBe(400);
    expect(mocks.authedFetch).not.toHaveBeenCalled();
  });

  it("rejects malformed JSON", async () => {
    const response = await POST(request({}, "key-1", "{"));

    expect(response.status).toBe(400);
    expect(mocks.authedFetch).not.toHaveBeenCalled();
  });

  it("requires a customer for a credit invoice", async () => {
    const response = await POST(
      request({ ...creditBody, customerId: null }),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      field: "customerId",
      message: "Choose a customer for a credit sale.",
    });
    expect(mocks.authedFetch).not.toHaveBeenCalled();
  });

  it("forwards the key and the exact create body, then returns 201", async () => {
    mocks.authedFetch.mockResolvedValueOnce(created);

    const response = await POST(request(creditBody));
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body).toMatchObject({ id: created.id, number: created.number });
    expect(mocks.authedFetch).toHaveBeenCalledTimes(1);

    const [path, token, init] = mocks.authedFetch.mock.calls[0];
    expect(path).toBe("/api/invoices");
    expect(token).toBe("token-1");
    expect(init.method).toBe("POST");
    expect(init.headers).toMatchObject({
      [IDEMPOTENCY_HEADER]: "key-1",
    });
    expect(JSON.parse(init.body)).toEqual(creditBody);
  });

  it("does not link a customer to a cash invoice", async () => {
    mocks.authedFetch.mockResolvedValueOnce({ ...created, type: "Cash" });

    const response = await POST(
      request({ ...creditBody, type: "Cash" }),
    );

    expect(response.status).toBe(201);
    const init = mocks.authedFetch.mock.calls[0][2];
    expect(JSON.parse(init.body)).toEqual({
      ...creditBody,
      type: "Cash",
      customerId: null,
      paymentMethod: "Cash",
      receivingAccountId: null,
      paymentReference: null,
    });
  });

  it("requires an account and reference for a bank cash sale", async () => {
    const response = await POST(
      request({
        ...creditBody,
        type: "Cash",
        paymentMethod: "BankTransfer",
      }),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      field: "receivingAccountId",
    });
    expect(mocks.authedFetch).not.toHaveBeenCalled();
  });

  it("rejects a receiving account on a physical cash sale", async () => {
    const response = await POST(
      request({
        ...creditBody,
        type: "Cash",
        paymentMethod: "Cash",
        receivingAccountId: CUSTOMER_ID,
      }),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      field: "receivingAccountId",
    });
    expect(mocks.authedFetch).not.toHaveBeenCalled();
  });

  it("passes insufficient-stock details through for the sale form", async () => {
    const details = [
      {
        itemId: ITEM_ID,
        name: "Cement 50kg",
        requested: 3,
        available: 2,
        baseUnit: "bag",
      },
    ];
    mocks.authedFetch.mockRejectedValueOnce(
      new ApiRequestError(
        409,
        "insufficient_stock",
        "Not enough stock to save this sale.",
        null,
        details,
      ),
    );

    const response = await POST(request(creditBody));

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({
      code: "insufficient_stock",
      message: "Not enough stock to save this sale.",
      field: null,
      details,
    });
  });

  it("passes a backend idempotency conflict through unchanged", async () => {
    mocks.authedFetch.mockRejectedValueOnce(
      new ApiRequestError(
        409,
        "idempotency_conflict",
        "That key was already used for a different sale.",
        IDEMPOTENCY_HEADER,
      ),
    );

    const response = await POST(request(creditBody));

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({
      code: "idempotency_conflict",
      message: "That key was already used for a different sale.",
      field: IDEMPOTENCY_HEADER,
    });
  });
});
