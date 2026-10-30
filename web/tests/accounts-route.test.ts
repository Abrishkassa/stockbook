import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as deactivateAccount } from "../app/api/accounts/[id]/deactivate/route";
import { PATCH as updateAccount } from "../app/api/accounts/[id]/route";
import { POST as createAccount } from "../app/api/accounts/route";
import { ROLES } from "../lib/roles";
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

const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111";

const accountBody = {
  name: " CBE Main ",
  accountNumber: "1000123456789",
  holderName: " Stockbook ",
  type: "Bank",
};

function request(body: unknown, method = "POST"): Request {
  return new Request("http://localhost/api/accounts", {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function context(id: string = ACCOUNT_ID) {
  return { params: Promise.resolve({ id }) };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireSession.mockResolvedValue({
    token: "token-1",
    user: { id: "user-1", role: ROLES.owner },
  });
});

describe("receiving account routes", () => {
  it("guards create, update and deactivate with Owner only", async () => {
    mocks.requireSession.mockRejectedValue(new UnauthorizedError());
    expect((await createAccount(request(accountBody))).status).toBe(401);
    expect((await updateAccount(request(accountBody, "PATCH"), context())).status).toBe(401);
    expect(
      (await deactivateAccount(request({}), context())).status,
    ).toBe(401);

    mocks.requireSession.mockRejectedValue(new ForbiddenError());
    expect((await createAccount(request(accountBody))).status).toBe(403);
    expect(mocks.authedFetch).not.toHaveBeenCalled();
    expect(mocks.requireSession).toHaveBeenCalledWith([ROLES.owner], "api");
  });

  it("trims and forwards a new account", async () => {
    mocks.authedFetch.mockResolvedValueOnce({
      id: ACCOUNT_ID,
      name: "CBE Main",
      accountNumber: "1000123456789",
      holderName: "Stockbook",
      type: "Bank",
      isActive: true,
    });

    const response = await createAccount(request(accountBody));

    expect(response.status).toBe(201);
    const [path, token, init] = mocks.authedFetch.mock.calls[0];
    expect(path).toBe("/api/accounts");
    expect(token).toBe("token-1");
    expect(JSON.parse(init.body)).toEqual({
      name: "CBE Main",
      accountNumber: "1000123456789",
      holderName: "Stockbook",
      type: "Bank",
    });
  });

  it("rejects a blank name before calling the backend", async () => {
    const response = await createAccount(
      request({ ...accountBody, name: "   " }),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ field: "name" });
    expect(mocks.authedFetch).not.toHaveBeenCalled();
  });

  it("updates an existing account and deactivates it", async () => {
    mocks.authedFetch.mockResolvedValueOnce({
      id: ACCOUNT_ID,
      name: "CBE New",
      accountNumber: "1000123456789",
      holderName: null,
      type: "Bank",
      isActive: true,
    });

    const update = await updateAccount(
      request({ ...accountBody, holderName: null }, "PATCH"),
      context(),
    );
    expect(update.status).toBe(200);
    expect(mocks.authedFetch.mock.calls[0][0]).toBe(
      `/api/accounts/${ACCOUNT_ID}`,
    );
    expect(JSON.parse(mocks.authedFetch.mock.calls[0][2].body)).toMatchObject({
      holderName: null,
    });

    mocks.authedFetch.mockResolvedValueOnce(undefined);
    const deactivate = await deactivateAccount(request({}), context());
    expect(deactivate.status).toBe(204);
    const [path, token, init] = mocks.authedFetch.mock.calls[1];
    expect(path).toBe(`/api/accounts/${ACCOUNT_ID}/deactivate`);
    expect(token).toBe("token-1");
    expect(init.method).toBe("POST");
  });

  it("returns 404 for a malformed account id", async () => {
    const response = await deactivateAccount(request({}), context("not-a-uuid"));
    expect(response.status).toBe(404);
    expect(mocks.authedFetch).not.toHaveBeenCalled();
  });
});
