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
export const OWNER_WAREHOUSE: readonly Role[] = [
  ROLES.owner,
  ROLES.warehouse,
];
export const OWNER_WAREHOUSE_ACCOUNTANT: readonly Role[] = [
  ROLES.owner,
  ROLES.warehouse,
  ROLES.accountant,
];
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

export function isRole(value: string | null | undefined): value is Role {
  return (
    value === ROLES.owner ||
    value === ROLES.sales ||
    value === ROLES.warehouse ||
    value === ROLES.accountant
  );
}
