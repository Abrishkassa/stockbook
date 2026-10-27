import type { Role } from "@/lib/api/types";
import {
  ALL_ROLES,
  OWNER_ACCOUNTANT,
  OWNER_SALES,
  OWNER_SALES_ACCOUNTANT,
  ROLES,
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
    href: "/invoices",
    label: strings.nav.invoices,
    roles: OWNER_SALES_ACCOUNTANT,
  },
  {
    href: "/payments",
    label: strings.nav.payments,
    roles: OWNER_ACCOUNTANT,
  },
  {
    href: "/customers",
    label: strings.nav.customers,
    roles: OWNER_SALES_ACCOUNTANT,
  },
  {
    href: "/stock",
    label: strings.nav.stock,
    roles: ALL_ROLES,
  },
  {
    href: "/settings/users",
    label: strings.nav.users,
    roles: [ROLES.owner],
  },
];

export function navItemsForRole(role: Role | null): NavItem[] {
  return definitions
    .filter((item) => role !== null && item.roles.includes(role))
    .map(({ href, label }) => ({ href, label }));
}
