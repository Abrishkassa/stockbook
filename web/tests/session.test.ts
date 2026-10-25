import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MeResponse } from "@/lib/api/types";
import { OWNER_ACCOUNTANT, OWNER_SALES, ROLES } from "@/lib/roles";
import { getMe } from "../lib/server/auth";
import { ApiRequestError } from "../lib/server/backend";
import { ForbiddenError, UnauthorizedError } from "../lib/server/errors";
import { requireSession } from "../lib/server/session";

vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("../lib/server/auth", () => ({ getMe: vi.fn() }));

class RedirectError extends Error {
  constructor(readonly path: string) {
    super(`redirect:${path}`);
    this.name = "RedirectError";
  }
}

const ownerUser: MeResponse = {
  id: "owner-id",
  email: "owner@dev.local",
  displayName: "Dev Owner",
  businessId: "business-id",
  role: ROLES.owner,
  isActive: true,
};

const salesUser: MeResponse = {
  ...ownerUser,
  id: "sales-id",
  email: "sales.review@dev.local",
  displayName: "Sales Reviewer",
  role: ROLES.sales,
};

function mockCookie(value: string | null) {
  vi.mocked(cookies).mockResolvedValue({
    get: (name: string) => (value ? { name, value } : undefined),
  } as Awaited<ReturnType<typeof cookies>>);
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(redirect).mockImplementation((path: string) => {
    throw new RedirectError(path);
  });
});

describe("requireSession", () => {
  it("redirects to /login when there is no session cookie", async () => {
    mockCookie(null);

    await expect(requireSession([ROLES.owner])).rejects.toMatchObject({
      path: "/login",
    });
    expect(getMe).not.toHaveBeenCalled();
  });

  it("returns the session when the role is allowed", async () => {
    mockCookie("owner-token");
    vi.mocked(getMe).mockResolvedValue(ownerUser);

    await expect(requireSession([ROLES.owner])).resolves.toEqual({
      token: "owner-token",
      user: ownerUser,
    });
  });

  it("allows Sales on a Sales page", async () => {
    mockCookie("sales-token");
    vi.mocked(getMe).mockResolvedValue(salesUser);

    await expect(requireSession(OWNER_SALES)).resolves.toEqual({
      token: "sales-token",
      user: salesUser,
    });
  });

  it("redirects Sales away from an Owner/Accountant-only page", async () => {
    mockCookie("sales-token");
    vi.mocked(getMe).mockResolvedValue(salesUser);

    await expect(requireSession(OWNER_ACCOUNTANT)).rejects.toMatchObject({
      path: "/forbidden",
    });
  });

  it("redirects an inactive user to the expired route", async () => {
    mockCookie("inactive-token");
    vi.mocked(getMe).mockResolvedValue({ ...ownerUser, isActive: false });

    await expect(requireSession([ROLES.owner])).rejects.toMatchObject({
      path: "/api/session/expired",
    });
  });

  it("redirects a user without a valid role to the expired route", async () => {
    mockCookie("no-role-token");
    vi.mocked(getMe).mockResolvedValue({ ...ownerUser, role: null });

    await expect(requireSession([ROLES.owner])).rejects.toMatchObject({
      path: "/api/session/expired",
    });
  });

  it("redirects to the expired route when the backend rejects the token", async () => {
    mockCookie("expired-token");
    vi.mocked(getMe).mockRejectedValue(new UnauthorizedError());

    await expect(requireSession([ROLES.owner])).rejects.toMatchObject({
      path: "/api/session/expired",
    });
  });

  it("redirects to /forbidden when the backend returns 403", async () => {
    mockCookie("forbidden-token");
    vi.mocked(getMe).mockRejectedValue(
      new ApiRequestError(403, "forbidden", "No access."),
    );

    await expect(requireSession([ROLES.owner])).rejects.toMatchObject({
      path: "/forbidden",
    });
  });

  it("throws typed errors instead of redirecting in API mode", async () => {
    mockCookie("sales-token");
    vi.mocked(getMe).mockResolvedValue(salesUser);

    await expect(
      requireSession(OWNER_ACCOUNTANT, "api"),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(redirect).not.toHaveBeenCalled();
  });

  it("throws UnauthorizedError for a missing cookie in API mode", async () => {
    mockCookie(null);

    await expect(
      requireSession([ROLES.owner], "api"),
    ).rejects.toBeInstanceOf(UnauthorizedError);
    expect(redirect).not.toHaveBeenCalled();
  });
});
