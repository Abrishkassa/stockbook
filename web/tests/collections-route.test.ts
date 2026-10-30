import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as confirmCollection } from "../app/api/collections/[id]/confirm/route";
import { POST as submitCollection } from "../app/api/collections/submit/route";
import { IDEMPOTENCY_HEADER } from "../lib/idempotency";
import { OWNER_ACCOUNTANT, OWNER_SALES_ACCOUNTANT } from "../lib/roles";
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

const SUBMISSION_ID = "44444444-4444-4444-8444-444444444444";

function request(
  body: unknown,
  key: string | null = "key-1",
  rawBody?: string,
): Request {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (key !== null) headers.set(IDEMPOTENCY_HEADER, key);
  return new Request("http://localhost/api/collections/submit", {
    method: "POST",
    headers,
    body: rawBody ?? JSON.stringify(body),
  });
}

function context(id: string = SUBMISSION_ID) {
  return { params: Promise.resolve({ id }) };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireSession.mockResolvedValue({
    token: "token-1",
    user: { id: "user-1", role: "Sales" },
  });
});

describe("collection submission routes", () => {
  it("guards submit with Owner, Sales or Accountant and requires a key", async () => {
    mocks.requireSession.mockRejectedValueOnce(new UnauthorizedError());
    expect(
      (await submitCollection(request({ declaredCash: 0 }))).status,
    ).toBe(401);
    expect(mocks.requireSession).toHaveBeenCalledWith(
      OWNER_SALES_ACCOUNTANT,
      "api",
    );

    mocks.requireSession.mockRejectedValueOnce(new ForbiddenError());
    expect(
      (await submitCollection(request({ declaredCash: 0 }))).status,
    ).toBe(403);

    const missing = await submitCollection(
      request({ declaredCash: 0 }, null),
    );
    expect(missing.status).toBe(400);
    await expect(missing.json()).resolves.toMatchObject({
      field: IDEMPOTENCY_HEADER,
    });
    expect(mocks.authedFetch).not.toHaveBeenCalled();
  });

  it("accepts a zero count and forwards a trimmed note", async () => {
    mocks.authedFetch.mockResolvedValueOnce({ id: SUBMISSION_ID });

    const response = await submitCollection(
      request({ declaredCash: 0, note: "  counted twice  " }),
    );

    expect(response.status).toBe(201);
    const [path, token, init] = mocks.authedFetch.mock.calls[0];
    expect(path).toBe("/api/collections/submit");
    expect(token).toBe("token-1");
    expect(init.headers).toMatchObject({ [IDEMPOTENCY_HEADER]: "key-1" });
    expect(JSON.parse(init.body)).toEqual({
      declaredCash: 0,
      note: "counted twice",
    });
  });

  it("rejects a negative count or overlong note", async () => {
    expect(
      (await submitCollection(request({ declaredCash: -1 }))).status,
    ).toBe(400);
    expect(
      (
        await submitCollection(
          request({ declaredCash: 10, note: "x".repeat(501) }),
        )
      ).status,
    ).toBe(400);
    expect(mocks.authedFetch).not.toHaveBeenCalled();
  });

  it("confirms with Owner or Accountant only", async () => {
    mocks.authedFetch.mockResolvedValueOnce({
      id: SUBMISSION_ID,
      status: "Confirmed",
    });

    const response = await confirmCollection(
      new Request("http://localhost", { method: "POST" }),
      context(),
    );

    expect(response.status).toBe(200);
    expect(mocks.requireSession).toHaveBeenCalledWith(
      OWNER_ACCOUNTANT,
      "api",
    );
    expect(mocks.authedFetch).toHaveBeenCalledWith(
      `/api/collections/${SUBMISSION_ID}/confirm`,
      "token-1",
      { method: "POST" },
    );

    const badId = await confirmCollection(
      new Request("http://localhost", { method: "POST" }),
      context("bad-id"),
    );
    expect(badId.status).toBe(404);
    expect(mocks.authedFetch).toHaveBeenCalledTimes(1);
  });
});
