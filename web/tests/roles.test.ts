import { describe, expect, it } from "vitest";
import {
  CUSTOMER_CREATE_ROLES,
  CUSTOMER_LEDGER_ROLES,
  canCreateCustomer,
  canViewCustomerLedger,
} from "../lib/roles";

/**
 * The ledger page passes CUSTOMER_LEDGER_ROLES to requireSession, so asserting the
 * constant and the helper here is the role guard test for that page.
 */
describe("customer role guard", () => {
  it("lets only Owner and Accountant see a ledger", () => {
    expect([...CUSTOMER_LEDGER_ROLES].sort()).toEqual(["Accountant", "Owner"]);
    expect(canViewCustomerLedger("Owner")).toBe(true);
    expect(canViewCustomerLedger("Accountant")).toBe(true);
    expect(canViewCustomerLedger("Sales")).toBe(false);
    expect(canViewCustomerLedger("Warehouse")).toBe(false);
    expect(canViewCustomerLedger(null)).toBe(false);
  });

  it("lets only Owner and Sales create a customer", () => {
    expect([...CUSTOMER_CREATE_ROLES].sort()).toEqual(["Owner", "Sales"]);
    expect(canCreateCustomer("Owner")).toBe(true);
    expect(canCreateCustomer("Sales")).toBe(true);
    expect(canCreateCustomer("Accountant")).toBe(false);
    expect(canCreateCustomer("Warehouse")).toBe(false);
    expect(canCreateCustomer(null)).toBe(false);
  });

  it("does not let Sales record a payment through the ledger roles", () => {
    // POST /api/payments reuses CUSTOMER_LEDGER_ROLES, matching the backend.
    expect(CUSTOMER_LEDGER_ROLES.includes("Sales")).toBe(false);
  });
});
