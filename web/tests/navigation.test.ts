import { describe, expect, it } from "vitest";
import { navItemsForRole } from "../lib/navigation";
import { ROLES } from "../lib/roles";

function labels(role: (typeof ROLES)[keyof typeof ROLES]) {
  return navItemsForRole(role).map((item) => item.label);
}

describe("role-aware navigation", () => {
  it("gives the owner every screen", () => {
    expect(labels(ROLES.owner)).toEqual([
      "Home",
      "Sale",
      "Collections",
      "Invoices",
      "Payments",
      "Customers",
      "Stock",
      "Movements",
      "Users",
      "Accounts",
    ]);
  });

  it("keeps Sales out of payments, movements and settings", () => {
    expect(labels(ROLES.sales)).toEqual([
      "Home",
      "Sale",
      "Collections",
      "Invoices",
      "Customers",
      "Stock",
    ]);
  });

  it("keeps the Accountant out of selling and settings", () => {
    expect(labels(ROLES.accountant)).toEqual([
      "Home",
      "Collections",
      "Invoices",
      "Payments",
      "Customers",
      "Stock",
      "Movements",
    ]);
  });

  it("keeps Warehouse to home, stock and movements", () => {
    expect(labels(ROLES.warehouse)).toEqual([
      "Home",
      "Stock",
      "Movements",
    ]);
  });

  it("shows nothing without a role", () => {
    expect(navItemsForRole(null)).toEqual([]);
  });
});
