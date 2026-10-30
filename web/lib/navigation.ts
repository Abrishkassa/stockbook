import type { Role } from "@/lib/api/types";
import type { IconName } from "@/components/icons";
import {
  ALL_ROLES,
  OWNER_ACCOUNTANT,
  OWNER_SALES,
  OWNER_SALES_ACCOUNTANT,
  OWNER_WAREHOUSE,
  OWNER_WAREHOUSE_ACCOUNTANT,
  ROLES,
} from "@/lib/roles";
import { strings } from "@/lib/strings";

export type NavLink = {
  href: string;
  label: string;
  icon: IconName;
  roles: readonly Role[];
};

export type NavGroup = {
  id: string;
  label: string;
  icon: IconName;
  roles: readonly Role[];
  children: NavLink[];
};

export type NavEntry =
  | { kind: "link"; link: NavLink }
  | { kind: "group"; group: NavGroup };

const CUSTOMERS: NavLink = {
  href: "/customers",
  label: strings.nav.customers,
  icon: "customers",
  roles: OWNER_SALES_ACCOUNTANT,
};

const STOCK_GROUP: NavGroup = {
  id: "stock",
  label: strings.nav.stock,
  icon: "stock",
  roles: ALL_ROLES,
  children: [
    {
      href: "/stock/new",
      label: strings.nav.addProduct,
      icon: "add-product",
      roles: OWNER_WAREHOUSE,
    },
    {
      href: "/stock",
      label: strings.nav.productList,
      icon: "product-list",
      roles: ALL_ROLES,
    },
    {
      href: "/stock/receive",
      label: strings.nav.receive,
      icon: "receive",
      roles: OWNER_WAREHOUSE,
    },
    {
      href: "/stock/adjust",
      label: strings.nav.adjust,
      icon: "adjust",
      roles: OWNER_WAREHOUSE,
    },
  ],
};

const REPORTS_GROUP: NavGroup = {
  id: "stock-reports",
  label: strings.nav.stockReports,
  icon: "reports",
  roles: ALL_ROLES,
  children: [
    {
      href: "/stock/balance",
      label: strings.nav.stockBalance,
      icon: "balance",
      roles: ALL_ROLES,
    },
    {
      href: "/stock/movements",
      label: strings.nav.movements,
      icon: "movements",
      roles: OWNER_WAREHOUSE_ACCOUNTANT,
    },
    {
      href: "/stock/bin-card",
      label: strings.nav.binCard,
      icon: "bin-card",
      roles: ALL_ROLES,
    },
  ],
};

const SETTINGS_GROUP: NavGroup = {
  id: "settings",
  label: strings.nav.settings,
  icon: "settings",
  roles: [ROLES.owner],
  children: [
    {
      href: "/settings/users",
      label: strings.nav.users,
      icon: "users",
      roles: [ROLES.owner],
    },
    {
      href: "/settings/accounts",
      label: strings.nav.accounts,
      icon: "accounts",
      roles: [ROLES.owner],
    },
  ],
};

const HEAD_LINKS: readonly NavLink[] = [
  {
    href: "/",
    label: strings.nav.home,
    icon: "home",
    roles: ALL_ROLES,
  },
  {
    href: "/sale",
    label: strings.nav.sale,
    icon: "sale",
    roles: OWNER_SALES,
  },
  {
    href: "/collections",
    label: strings.nav.collections,
    icon: "collections",
    roles: OWNER_SALES_ACCOUNTANT,
  },
  {
    href: "/invoices",
    label: strings.nav.invoices,
    icon: "invoices",
    roles: OWNER_SALES_ACCOUNTANT,
  },
  {
    href: "/payments",
    label: strings.nav.payments,
    icon: "payments",
    roles: OWNER_ACCOUNTANT,
  },
  CUSTOMERS,
];

const TAIL_LINKS: readonly NavLink[] = [];

/** Phone bottom-bar entries, before role filtering. Everything else lives under "More". */
const PHONE_PRIMARY_HREFS = ["/", "/sale", "/customers", "/stock"] as const;

function allowed(role: Role | null, roles: readonly Role[]): boolean {
  return role !== null && roles.includes(role);
}

function linksForRole(
  links: readonly NavLink[],
  role: Role | null,
): NavLink[] {
  return links.filter((link) => allowed(role, link.roles));
}

function groupsForRole(
  groups: readonly NavGroup[],
  role: Role | null,
): NavGroup[] {
  return groups
    .map((group) => ({
      ...group,
      children: linksForRole(group.children, role),
    }))
    .filter(
      (group) =>
        allowed(role, group.roles) && group.children.length > 0,
    );
}

/**
 * The whole menu for one role. Hiding items is a convenience only: every page calls
 * requireSession again, so the backend still decides what a role may read.
 */
export function navEntriesForRole(role: Role | null): NavEntry[] {
  if (role === null) return [];

  const entries: NavEntry[] = [];

  for (const link of HEAD_LINKS) {
    if (allowed(role, link.roles)) entries.push({ kind: "link", link });
  }

  for (const group of [STOCK_GROUP, REPORTS_GROUP, SETTINGS_GROUP]) {
    const [filtered] = groupsForRole([group], role);
    if (filtered) entries.push({ kind: "group", group: filtered });
  }

  for (const link of linksForRole(TAIL_LINKS, role)) {
    entries.push({ kind: "link", link });
  }

  return entries;
}

export type PhoneNav = {
  primary: NavLink[];
  groups: NavGroup[];
  links: NavLink[];
};

function flattenHrefs(entries: NavEntry[]): string[] {
  return entries.flatMap((entry) =>
    entry.kind === "link"
      ? [entry.link.href]
      : entry.group.children.map((child) => child.href),
  );
}

/**
 * Phone navigation keeps four text links in the bottom bar. "More" lists every other
 * item the role may use, with the same groups as the desktop rail.
 */
export function phoneNavForRole(role: Role | null): PhoneNav {
  const entries = navEntriesForRole(role);
  const primarySet = new Set<string>(PHONE_PRIMARY_HREFS);

  const topLinks = entries.flatMap((entry) =>
    entry.kind === "link" ? [entry.link] : [],
  );
  const allLinks = entries.flatMap((entry) =>
    entry.kind === "link" ? [entry.link] : entry.group.children,
  );

  const primary = PHONE_PRIMARY_HREFS.map((href) =>
    allLinks.find((link) => link.href === href),
  )
    .filter((link): link is NavLink => link !== undefined)
    .map((link) =>
      link.href === "/stock"
        ? { ...link, label: strings.nav.stock }
        : link,
    );

  const links = topLinks.filter((link) => !primarySet.has(link.href));
  const groups: NavGroup[] = [];

  for (const entry of entries) {
    if (entry.kind !== "group") continue;
    const children = entry.group.children.filter(
      (child) => !primarySet.has(child.href),
    );
    if (children.length > 0) groups.push({ ...entry.group, children });
  }

  return { primary, groups, links };
}

/** Longest matching href wins, so /stock/movements does not also light up /stock. */
export function activeHrefFor(
  pathname: string,
  hrefs: readonly string[],
): string | null {
  const matches = hrefs.filter((href) =>
    href === "/"
      ? pathname === "/"
      : pathname === href || pathname.startsWith(`${href}/`),
  );

  return (
    matches.sort((a, b) => b.length - a.length)[0] ?? null
  );
}

export function allHrefs(entries: NavEntry[]): string[] {
  return flattenHrefs(entries);
}
