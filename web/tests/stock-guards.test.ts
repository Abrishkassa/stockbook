import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import StockPage from "../app/(app)/stock/page";
import StockDetailPage from "../app/(app)/stock/[id]/page";
import EditStockItemPage from "../app/(app)/stock/[id]/edit/page";
import AdjustStockPage from "../app/(app)/stock/adjust/page";
import NewStockItemPage from "../app/(app)/stock/new/page";
import ReceiveStockPage from "../app/(app)/stock/receive/page";
import type { ItemListItem } from "../lib/api/types";
import { ALL_ROLES, OWNER_WAREHOUSE, ROLES } from "../lib/roles";
import { ApiRequestError } from "../lib/server/backend";
import { UnauthorizedError } from "../lib/server/errors";

const mocks = vi.hoisted(() => ({
  requireSession: vi.fn(),
  getItems: vi.fn(),
  getItem: vi.fn(),
  getBinCard: vi.fn(),
  notFound: vi.fn(),
}));

vi.mock("@/lib/server/session", () => ({
  requireSession: mocks.requireSession,
}));

vi.mock("@/lib/server/items", () => ({
  getItems: mocks.getItems,
  getItem: mocks.getItem,
  getBinCard: mocks.getBinCard,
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

const ITEM_ID = "11111111-1111-4111-8111-111111111111";

const item: ItemListItem = {
  id: ITEM_ID,
  name: "Cement 50kg",
  sku: "CEM-50",
  baseUnit: "kg",
  reorderLevel: 100,
  balance: 1850,
  isLow: false,
  sellingUnits: [{ unitName: "bag", factorToBase: 50 }],
};

function session(role: (typeof ROLES)[keyof typeof ROLES]) {
  return {
    token: "token-1",
    user: { id: "user-1", role },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireSession.mockResolvedValue(session(ROLES.owner));
  mocks.getItems.mockResolvedValue([item]);
  mocks.getItem.mockResolvedValue(item);
  mocks.getBinCard.mockResolvedValue([]);
  mocks.notFound.mockImplementation(() => {
    throw new Error("NEXT_NOT_FOUND");
  });
});

describe("stock list page guard", () => {
  it("allows every signed-in role to read stock", async () => {
    const element = (await StockPage()) as ReactElement<{
      canWrite: boolean;
    }>;

    expect(mocks.requireSession).toHaveBeenCalledWith(ALL_ROLES);
    expect(mocks.getItems).toHaveBeenCalledWith("token-1");
    expect(element.props.canWrite).toBe(true);
  });

  it("keeps Sales and Accountant read-only", async () => {
    mocks.requireSession.mockResolvedValueOnce(session(ROLES.sales));
    const salesElement = (await StockPage()) as ReactElement<{
      canWrite: boolean;
    }>;
    expect(salesElement.props.canWrite).toBe(false);

    mocks.requireSession.mockResolvedValueOnce(session(ROLES.accountant));
    const accountantElement = (await StockPage()) as ReactElement<{
      canWrite: boolean;
    }>;
    expect(accountantElement.props.canWrite).toBe(false);
  });

  it("stops before loading items when the session is rejected", async () => {
    mocks.requireSession.mockRejectedValueOnce(new Error("forbidden"));

    await expect(StockPage()).rejects.toThrow("forbidden");
    expect(mocks.getItems).not.toHaveBeenCalled();
  });
});

describe("stock detail page guard", () => {
  it("loads the item and bin card for every role", async () => {
    mocks.requireSession.mockResolvedValueOnce(session(ROLES.accountant));

    const element = (await StockDetailPage({
      params: Promise.resolve({ id: ITEM_ID }),
    })) as ReactElement<{ canWrite: boolean }>;

    expect(mocks.requireSession).toHaveBeenCalledWith(ALL_ROLES);
    expect(mocks.getItem).toHaveBeenCalledWith("token-1", ITEM_ID);
    expect(mocks.getBinCard).toHaveBeenCalledWith("token-1", ITEM_ID);
    expect(element.props.canWrite).toBe(false);
  });

  it("shows not found for a missing item", async () => {
    mocks.getItem.mockRejectedValueOnce(
      new ApiRequestError(404, "item_not_found", "Item not found."),
    );

    await expect(
      StockDetailPage({ params: Promise.resolve({ id: "missing" }) }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.notFound).toHaveBeenCalled();
  });

  it("clears an expired session instead of rendering", async () => {
    mocks.getItem.mockRejectedValueOnce(new UnauthorizedError());

    await expect(
      StockDetailPage({ params: Promise.resolve({ id: ITEM_ID }) }),
    ).rejects.toThrow("NEXT_REDIRECT:/api/session/expired");
  });
});

describe("stock write page guards", () => {
  it("allows only Owner and Warehouse to open write screens", async () => {
    await NewStockItemPage();
    await EditStockItemPage({ params: Promise.resolve({ id: ITEM_ID }) });
    await ReceiveStockPage({ searchParams: Promise.resolve({}) });
    await AdjustStockPage({ searchParams: Promise.resolve({}) });

    expect(mocks.requireSession).toHaveBeenCalledTimes(4);
    for (const call of mocks.requireSession.mock.calls) {
      expect(call[0]).toEqual(OWNER_WAREHOUSE);
    }
    expect(mocks.getItem).toHaveBeenCalledWith("token-1", ITEM_ID);
    expect(mocks.getItems).toHaveBeenCalledTimes(2);
  });

  it("passes a selected item through the receive and adjust pages", async () => {
    await ReceiveStockPage({
      searchParams: Promise.resolve({ itemId: ITEM_ID }),
    });
    await AdjustStockPage({
      searchParams: Promise.resolve({ itemId: ITEM_ID }),
    });

    const receiveElement = (
      (await ReceiveStockPage({
        searchParams: Promise.resolve({ itemId: ITEM_ID }),
      })) as ReactElement<{ initialItemId?: string }>
    ).props.initialItemId;
    const adjustElement = (
      (await AdjustStockPage({
        searchParams: Promise.resolve({ itemId: ITEM_ID }),
      })) as ReactElement<{ initialItemId?: string }>
    ).props.initialItemId;

    expect(receiveElement).toBe(ITEM_ID);
    expect(adjustElement).toBe(ITEM_ID);
  });
});
