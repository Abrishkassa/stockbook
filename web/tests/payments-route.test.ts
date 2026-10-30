import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "../app/api/payments/route";
import { IDEMPOTENCY_HEADER } from "../lib/idempotency";
import { OWNER_SALES_ACCOUNTANT } from "../lib/roles";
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

const CUSTOMER_ID = "22222222-2222-4222-8222-222222222222";
const ACCOUNT_ID = "33333333-3333-4333-8333-333333333333";

function request(
  body: unknown,
  key: string | null = "key-1",
  rawBody?: string,
): Request {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (key !== null) headers.set(IDEMPOTENCY_HEADER, key);
  return new Request("http://localhost/api/payments", {
    method: "POST",
    headers,
    body: rawBody ?? JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireSession.mockResolvedValue({
    token: "token-1",
    user: { id: "user-1", role: "Sales" },
  });
});

describe("POST /api/payments", () => {
  it("guards with Owner, Sales or Accountant and requires an Idempotency-Key", async () => {
    mocks.requireSession.mockRejectedValueOnce(new UnauthorizedError());
    expect(
      (
        await POST(
          request({ customerId: CUSTOMER_ID, amount: 10, method: "Cash" }),
        )
      ).status,
    ).toBe(401);
    expect(mocks.requireSession).toHaveBeenCalledWith(
      OWNER_SALES_ACCOUNTANT,
      "api",
    );

    mocks.requireSession.mockRejectedValueOnce(new ForbiddenError());
    expect(
      (
        await POST(
          request({ customerId: CUSTOMER_ID, amount: 10, method: "Cash" }),
        )
      ).status,
    ).toBe(403);

    const missing = await POST(
      request({ customerId: CUSTOMER_ID, amount: 10, method: "Cash" }, null),
    );
    expect(missing.status).toBe(400);
    await expect(missing.json()).resolves.toMatchObject({
      field: IDEMPOTENCY_HEADER,
    });
    expect(mocks.authedFetch).not.toHaveBeenCalled();
  });

  it("requires an account and reference for bank and mobile money", async () => {
    const response = await POST(
      request({
        customerId: CUSTOMER_ID,
        amount: 100,
        method: "BankTransfer",
      }),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      field: "receivingAccountId",
    });
    expect(mocks.authedFetch).not.toHaveBeenCalled();
  });

  it("forwards a cash payment with a null account and returns 201", async () => {
    mocks.authedFetch.mockResolvedValueOnce({
      id: "payment-1",
      customerId: CUSTOMER_ID,
      amount: 500,
      method: "Cash",
      receivingAccountId: null,
      receivingAccountName: null,
      receivedAt: "2026-10-27T10:00:00Z",
      reference: null,
      voided: false,
      voidedAt: null,
      voidReason: null,
      createdByUserId: "user-1",
      createdByName: "Sara",
    });

    const response = await POST(
      request({
        customerId: CUSTOMER_ID,
        amount: 500,
        method: "Cash",
        reference: "   ",
      }),
    );

    expect(response.status).toBe(201);
    const [path, token, init] = mocks.authedFetch.mock.calls[0];
    expect(path).toBe("/api/payments");
    expect(token).toBe("token-1");
    expect(init.headers).toMatchObject({ [IDEMPOTENCY_HEADER]: "key-1" });
    expect(JSON.parse(init.body)).toEqual({
      customerId: CUSTOMER_ID,
      amount: 500,
      method: "Cash",
      receivingAccountId: null,
      reference: null,
      date: null,
    });
  });

  it("forwards a bank payment only with its active account and reference", async () => {
    mocks.authedFetch.mockResolvedValueOnce({ id: "payment-2" });

    const response = await POST(
      request({
        customerId: CUSTOMER_ID,
        amount: 250.25,
        method: "BankTransfer",
        receivingAccountId: ACCOUNT_ID,
        reference: " FT-1 ",
      }),
    );

    expect(response.status).toBe(201);
    expect(JSON.parse(mocks.authedFetch.mock.calls[0][2].body)).toMatchObject({
      receivingAccountId: ACCOUNT_ID,
      reference: "FT-1",
    });
  });

  it("rejects malformed JSON and non-positive amounts", async () => {
    expect((await POST(request({}, "key-1", "{"))).status).toBe(400);
    expect(
      (
        await POST(
          request({ customerId: CUSTOMER_ID, amount: 0, method: "Cash" }),
        )
      ).status,
    ).toBe(400);
    expect(mocks.authedFetch).not.toHaveBeenCalled();
  });
});
