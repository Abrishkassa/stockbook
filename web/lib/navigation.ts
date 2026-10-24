import type { Role } from "@/lib/api/types";
import {
  ALL_ROLES,
  OWNER_SALES,
  OWNER_SALES_ACCOUNTANT,
  OWNER_SALES_WAREHOUSE,
} from "@/lib/roles";
import { strings } from "@/lib/strings";

export type NavItem = {
  href: string;
  label: string;
};

type NavDefinition = NavItem & {
  roles: readonly Role[];
};

const definitions: readonly NavDefinition[] = [
  {
    href: "/",
    label: strings.nav.home,
    roles: ALL_ROLES,
  },
  {
    href: "/sale",
    label: strings.nav.sale,
    roles: OWNER_SALES,
  },
  {
    href: "/customers",
    label: strings.nav.customers,
    roles: OWNER_SALES_ACCOUNTANT,
  },
  {
    href: "/stock",
    label: strings.nav.stock,
    roles: OWNER_SALES_WAREHOUSE,
  },
];

export function navItemsForRole(role: Role | null): NavItem[] {
  return definitions
    .filter((item) => role !== null && item.roles.includes(role))
    .map(({ href, label }) => ({ href, label }));
}
