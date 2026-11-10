import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as createCustomer } from "../app/api/customers/route";
import { OWNER_SALES, ROLES } from "../lib/roles";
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

const CUSTOMER_ID = "55555555-5555-4555-8555-555555555555";

const customerBody = {
  name: " Abebe Trading ",
  phone: " 0911000000 ",
  creditLimit: 5_000,
};

function request(body: unknown): Request {
  return new Request("http://localhost/api/customers", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireSession.mockResolvedValue({
    token: "token-1",
    user: { id: "user-1", role: ROLES.owner },
  });
});

describe("POST /api/customers", () => {
  it("guards creation with Owner and Sales", async () => {
    mocks.requireSession.mockRejectedValue(new UnauthorizedError());
    expect((await createCustomer(request(customerBody))).status).toBe(401);

    mocks.requireSession.mockRejectedValue(new ForbiddenError());
    expect((await createCustomer(request(customerBody))).status).toBe(403);
    expect(mocks.authedFetch).not.toHaveBeenCalled();
    expect(mocks.requireSession).toHaveBeenCalledWith(OWNER_SALES, "api");
  });

  it("trims and forwards an owner's customer with a credit limit", async () => {
    mocks.authedFetch.mockResolvedValueOnce({
      id: CUSTOMER_ID,
      name: "Abebe Trading",
      phone: "0911000000",
      creditLimit: 5_000,
    });

    const response = await createCustomer(request(customerBody));

    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toEqual({
      id: CUSTOMER_ID,
      name: "Abebe Trading",
      phone: "0911000000",
      creditLimit: 5_000,
    });
    const [path, token, init] = mocks.authedFetch.mock.calls[0];
    expect(path).toBe("/api/customers");
    expect(token).toBe("token-1");
    expect(JSON.parse(init.body)).toEqual({
      name: "Abebe Trading",
      phone: "0911000000",
      creditLimit: 5_000,
    });
  });

  it("lets Sales add a customer without a credit limit", async () => {
    mocks.requireSession.mockResolvedValueOnce({
      token: "token-1",
      user: { id: "user-1", role: ROLES.sales },
    });
    mocks.authedFetch.mockResolvedValueOnce({
      id: CUSTOMER_ID,
      name: "Walk in",
      phone: null,
      creditLimit: null,
    });

    const response = await createCustomer(
      request({ name: "Walk in", phone: "  ", creditLimit: null }),
    );

    expect(response.status).toBe(201);
    expect(JSON.parse(mocks.authedFetch.mock.calls[0][2].body)).toEqual({
      name: "Walk in",
      phone: null,
      creditLimit: null,
    });
  });

  it("rejects a credit limit from Sales before calling the backend", async () => {
    mocks.requireSession.mockResolvedValueOnce({
      token: "token-1",
      user: { id: "user-1", role: ROLES.sales },
    });

    const response = await createCustomer(request(customerBody));

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({
      code: "forbidden",
      field: "creditLimit",
    });
    expect(mocks.authedFetch).not.toHaveBeenCalled();
  });

  it("rejects a blank name and a negative credit limit", async () => {
    const blankName = await createCustomer(
      request({ ...customerBody, name: "   " }),
    );
    expect(blankName.status).toBe(400);
    await expect(blankName.json()).resolves.toMatchObject({ field: "name" });

    const negative = await createCustomer(
      request({ ...customerBody, creditLimit: -1 }),
    );
    expect(negative.status).toBe(400);
    await expect(negative.json()).resolves.toMatchObject({
      field: "creditLimit",
    });
    expect(mocks.authedFetch).not.toHaveBeenCalled();
  });
});
