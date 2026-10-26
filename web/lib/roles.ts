import type { Role } from "@/lib/api/types";

export const ROLES = {
  owner: "Owner",
  sales: "Sales",
  warehouse: "Warehouse",
  accountant: "Accountant",
} as const satisfies Record<string, Role>;

export const ALL_ROLES: readonly Role[] = [
  ROLES.owner,
  ROLES.sales,
  ROLES.warehouse,
  ROLES.accountant,
];

export const OWNER_ACCOUNTANT: readonly Role[] = [ROLES.owner, ROLES.accountant];
export const OWNER_SALES: readonly Role[] = [ROLES.owner, ROLES.sales];
export const OWNER_SALES_ACCOUNTANT: readonly Role[] = [
  ROLES.owner,
  ROLES.sales,
  ROLES.accountant,
];
export const OWNER_SALES_WAREHOUSE: readonly Role[] = [
  ROLES.owner,
  ROLES.sales,
  ROLES.warehouse,
];

/**
 * Role sets used by both the pages and the nav. The pages pass these to requireSession,
 * so the guard and the test that checks it cannot drift apart.
 */
export const CUSTOMER_LIST_ROLES = OWNER_SALES_ACCOUNTANT;
export const CUSTOMER_CREATE_ROLES = OWNER_SALES;
export const CUSTOMER_LEDGER_ROLES = OWNER_ACCOUNTANT;

export function canCreateCustomer(role: Role | null): boolean {
  return role !== null && CUSTOMER_CREATE_ROLES.includes(role);
}

export function canViewCustomerLedger(role: Role | null): boolean {
  return role !== null && CUSTOMER_LEDGER_ROLES.includes(role);
}

export function isRole(value: string | null | undefined): value is Role {
  return (
    value === ROLES.owner ||
    value === ROLES.sales ||
    value === ROLES.warehouse ||
    value === ROLES.accountant
  );
}
