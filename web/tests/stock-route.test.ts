import { beforeEach, describe, expect, it, vi } from "vitest";
import { PATCH as updateItem } from "../app/api/items/[id]/route";
import { POST as createItem } from "../app/api/items/route";
import { POST as adjustStock } from "../app/api/stock/adjust/route";
import { POST as receiveStock } from "../app/api/stock/receive/route";
import type { ItemListItem } from "../lib/api/types";
import { IDEMPOTENCY_HEADER } from "../lib/idempotency";
import { OWNER_WAREHOUSE } from "../lib/roles";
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
const ITEM_PATH = `/api/items/${ITEM_ID}`;

const item: ItemListItem = {
  id: ITEM_ID,
  name: "Cement 50kg",
  sku: "CEM-50",
  baseUnit: "kg",
  reorderLevel: 100,
  balance: 0,
  isLow: false,
  sellingUnits: [{ unitName: "bag", factorToBase: 50 }],
};

function request(
  path: string,
  body: unknown,
  key: string | null = null,
  rawBody?: string,
): Request {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (key !== null) headers.set(IDEMPOTENCY_HEADER, key);
  return new Request(`http://localhost${path}`, {
    method: "POST",
    headers,
    body: rawBody ?? JSON.stringify(body),
  });
}

function patchRequest(body: unknown): Request {
  return new Request(`http://localhost${ITEM_PATH}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

const itemBody = {
  name: "Cement 50kg",
  sku: "CEM-50",
  baseUnit: "kg",
  reorderLevel: 100,
  sellingUnits: [{ unitName: "bag", factorToBase: 50 }],
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireSession.mockResolvedValue({
    token: "token-1",
    user: { id: "user-1", role: "Owner" },
  });
});

describe("item write routes", () => {
  it("guards create and update with Owner/Warehouse", async () => {
    mocks.requireSession.mockRejectedValueOnce(new UnauthorizedError());

    const createResponse = await createItem(request("/api/items", itemBody));
    expect(createResponse.status).toBe(401);
    expect(mocks.requireSession).toHaveBeenCalledWith(
      OWNER_WAREHOUSE,
      "api",
    );
    expect(mocks.authedFetch).not.toHaveBeenCalled();

    mocks.requireSession.mockRejectedValueOnce(new ForbiddenError());
    const updateResponse = await updateItem(
      patchRequest(itemBody),
      { params: Promise.resolve({ id: ITEM_ID }) },
    );
    expect(updateResponse.status).toBe(403);
    expect(mocks.authedFetch).not.toHaveBeenCalled();
  });

  it("maps web selling units to the backend conversions field", async () => {
    mocks.authedFetch.mockResolvedValueOnce(item);

    const response = await createItem(request("/api/items", itemBody));
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body).toMatchObject({ id: ITEM_ID });
    const [path, token, init] = mocks.authedFetch.mock.calls[0];
    expect(path).toBe("/api/items");
    expect(token).toBe("token-1");
    expect(JSON.parse(init.body)).toEqual({
      name: "Cement 50kg",
      sku: "CEM-50",
      baseUnit: "kg",
      reorderLevel: 100,
      conversions: [{ unitName: "bag", factorToBase: 50 }],
    });
  });

  it("sends an empty code so the backend can clear an existing SKU", async () => {
    mocks.authedFetch.mockResolvedValueOnce({ ...item, sku: null });

    const response = await updateItem(
      patchRequest({ ...itemBody, sku: "" }),
      { params: Promise.resolve({ id: ITEM_ID }) },
    );

    expect(response.status).toBe(200);
    const [, , init] = mocks.authedFetch.mock.calls[0];
    expect(JSON.parse(init.body).sku).toBe("");
  });

  it("forwards a base-unit lock error message unchanged", async () => {
    const message =
      "The base unit cannot change after this item has stock movements.";
    mocks.authedFetch.mockRejectedValueOnce(
      new ApiRequestError(409, "base_unit_locked", message),
    );

    const response = await updateItem(
      patchRequest({ ...itemBody, baseUnit: "pcs" }),
      { params: Promise.resolve({ id: ITEM_ID }) },
    );

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({
      code: "base_unit_locked",
      message,
      field: null,
    });
  });
});

describe("stock movement routes", () => {
  it("rejects a missing Idempotency-Key before calling the backend", async () => {
    const response = await receiveStock(
      request("/api/stock/receive", {
        itemId: ITEM_ID,
        quantity: 2,
        unit: "kg",
        note: null,
      }),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      field: IDEMPOTENCY_HEADER,
    });
    expect(mocks.authedFetch).not.toHaveBeenCalled();
  });

  it("forwards the receive key and body, then returns an empty 204", async () => {
    mocks.authedFetch.mockResolvedValueOnce(undefined);

    const response = await receiveStock(
      request(
        "/api/stock/receive",
        { itemId: ITEM_ID, quantity: 2, unit: "bag", note: "truck" },
        "key-receive",
      ),
    );

    expect(response.status).toBe(204);
    await expect(response.text()).resolves.toBe("");
    const [path, token, init] = mocks.authedFetch.mock.calls[0];
    expect(path).toBe("/api/stock/receive");
    expect(token).toBe("token-1");
    expect(init.headers).toMatchObject({
      [IDEMPOTENCY_HEADER]: "key-receive",
    });
    expect(JSON.parse(init.body)).toEqual({
      itemId: ITEM_ID,
      quantity: 2,
      unit: "bag",
      supplierName: null,
      documentRef: null,
      note: "truck",
    });
  });

  it("forwards supplier, document and owner cost on receipt", async () => {
    mocks.authedFetch.mockResolvedValueOnce(undefined);

    const response = await receiveStock(
      request(
        "/api/stock/receive",
        {
          itemId: ITEM_ID,
          quantity: 2,
          unit: "bag",
          supplierName: " Messebo ",
          documentRef: " DN-42 ",
          unitCost: 1200,
          note: null,
        },
        "key-cost",
      ),
    );

    expect(response.status).toBe(204);
    expect(JSON.parse(mocks.authedFetch.mock.calls[0][2].body)).toMatchObject({
      supplierName: "Messebo",
      documentRef: "DN-42",
      unitCost: 1200,
    });
  });

  it("strips unit cost from a Warehouse receipt", async () => {
    mocks.requireSession.mockResolvedValueOnce({
      token: "token-1",
      user: { id: "user-1", role: "Warehouse" },
    });
    mocks.authedFetch.mockResolvedValueOnce(undefined);

    const response = await receiveStock(
      request(
        "/api/stock/receive",
        {
          itemId: ITEM_ID,
          quantity: 2,
          unit: "bag",
          supplierName: "Messebo",
          documentRef: "DN-42",
          unitCost: 1200,
          note: null,
        },
        "key-warehouse",
      ),
    );

    expect(response.status).toBe(204);
    const body = JSON.parse(mocks.authedFetch.mock.calls[0][2].body);
    expect(body).toMatchObject({
      supplierName: "Messebo",
      documentRef: "DN-42",
    });
    expect(body).not.toHaveProperty("unitCost");
  });

  it("forwards a signed adjustment and required reason", async () => {
    mocks.authedFetch.mockResolvedValueOnce(undefined);

    const response = await adjustStock(
      request(
        "/api/stock/adjust",
        {
          itemId: ITEM_ID,
          quantity: -3,
          unit: "bag",
          reason: "damaged bags",
        },
        "key-adjust",
      ),
    );

    expect(response.status).toBe(204);
    const [path, , init] = mocks.authedFetch.mock.calls[0];
    expect(path).toBe("/api/stock/adjust");
    expect(init.headers).toMatchObject({
      [IDEMPOTENCY_HEADER]: "key-adjust",
    });
    expect(JSON.parse(init.body)).toEqual({
      itemId: ITEM_ID,
      quantity: -3,
      unit: "bag",
      reason: "damaged bags",
    });
  });

  it("passes an over-removal conflict and its details through", async () => {
    const details = [
      {
        itemId: ITEM_ID,
        name: "Cement 50kg",
        requested: 11,
        available: 10,
        baseUnit: "kg",
      },
    ];
    mocks.authedFetch.mockRejectedValueOnce(
      new ApiRequestError(
        409,
        "insufficient_stock",
        "That adjustment would put stock below zero.",
        null,
        details,
      ),
    );

    const response = await adjustStock(
      request(
        "/api/stock/adjust",
        {
          itemId: ITEM_ID,
          quantity: -11,
          unit: "kg",
          reason: "damage",
        },
        "key-short",
      ),
    );

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({
      code: "insufficient_stock",
      details,
    });
  });

  it("passes an idempotency conflict through with the same key", async () => {
    mocks.authedFetch.mockRejectedValueOnce(
      new ApiRequestError(
        409,
        "idempotency_conflict",
        "This Idempotency-Key was already used with a different request.",
        IDEMPOTENCY_HEADER,
      ),
    );

    const response = await adjustStock(
      request(
        "/api/stock/adjust",
        {
          itemId: ITEM_ID,
          quantity: -1,
          unit: "kg",
          reason: "damage",
        },
        "key-conflict",
      ),
    );

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({
      code: "idempotency_conflict",
      field: IDEMPOTENCY_HEADER,
    });
  });

  it("rejects a zero adjustment before calling the backend", async () => {
    const response = await adjustStock(
      request(
        "/api/stock/adjust",
        { itemId: ITEM_ID, quantity: 0, unit: "kg", reason: "no change" },
        "key-zero",
      ),
    );

    expect(response.status).toBe(400);
    expect(mocks.authedFetch).not.toHaveBeenCalled();
  });
});
