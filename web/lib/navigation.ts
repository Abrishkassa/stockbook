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
  /** Shown under the small "Reports" divider inside the group, not as a nested group. */
  reports?: NavLink[];
};

export type NavEntry =
  | { kind: "link"; link: NavLink }
  | { kind: "group"; group: NavGroup };

const HOME: NavLink = {
  href: "/",
  label: strings.nav.home,
  icon: "home",
  roles: ALL_ROLES,
};

/** The desktop sidebar has a New sale button instead of a plain link. */
export const SALE_LINK: NavLink = {
  href: "/sale",
  label: strings.nav.sale,
  icon: "sale",
  roles: OWNER_SALES,
};

const SALES_GROUP: NavGroup = {
  id: "sales",
  label: strings.nav.sales,
  icon: "sale",
  roles: OWNER_SALES_ACCOUNTANT,
  children: [
    {
      href: "/invoices",
      label: strings.nav.invoices,
      icon: "invoices",
      roles: OWNER_SALES_ACCOUNTANT,
    },
    {
      href: "/customers",
      label: strings.nav.customers,
      icon: "customers",
      roles: OWNER_SALES_ACCOUNTANT,
    },
  ],
};

const MONEY_GROUP: NavGroup = {
  id: "money",
  label: strings.nav.money,
  icon: "payments",
  roles: OWNER_SALES_ACCOUNTANT,
  children: [
    {
      href: "/collections",
      label: strings.nav.collections,
      icon: "collections",
      roles: OWNER_SALES_ACCOUNTANT,
    },
    {
      href: "/payments",
      label: strings.nav.payments,
      icon: "payments",
      roles: OWNER_ACCOUNTANT,
    },
  ],
};

const STOCK_GROUP: NavGroup = {
  id: "stock",
  label: strings.nav.stock,
  icon: "stock",
  roles: ALL_ROLES,
  children: [
    {
      href: "/stock",
      label: strings.nav.products,
      icon: "product-list",
      roles: ALL_ROLES,
    },
    {
      href: "/stock/new",
      label: strings.nav.addProduct,
      icon: "add-product",
      roles: OWNER_WAREHOUSE,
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
    {
      href: "/prices",
      label: strings.nav.priceList,
      icon: "invoices",
      roles: OWNER_SALES_ACCOUNTANT,
    },
    {
      href: "/stock/pending-costs",
      label: strings.nav.pendingCosts,
      icon: "adjust",
      roles: OWNER_ACCOUNTANT,
    },
  ],
  reports: [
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
    {
      href: "/reports/profit",
      label: strings.nav.profit,
      icon: "reports",
      roles: [ROLES.owner],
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

const DEFINITIONS: readonly NavGroup[] = [
  SALES_GROUP,
  MONEY_GROUP,
  STOCK_GROUP,
  SETTINGS_GROUP,
];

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

function groupForRole(group: NavGroup, role: Role | null): NavGroup | null {
  if (!allowed(role, group.roles)) return null;

  const children = linksForRole(group.children, role);
  const reports = group.reports ? linksForRole(group.reports, role) : [];

  if (children.length === 0 && reports.length === 0) return null;

  return {
    ...group,
    children,
    ...(group.reports ? { reports } : {}),
  };
}

/**
 * The whole menu for one role. Hiding items is a convenience only: every page calls
 * requireSession again, so the backend still decides what a role may read.
 */
export function navEntriesForRole(role: Role | null): NavEntry[] {
  if (role === null) return [];

  const entries: NavEntry[] = [];
  if (allowed(role, HOME.roles)) entries.push({ kind: "link", link: HOME });

  for (const definition of DEFINITIONS) {
    const group = groupForRole(definition, role);
    if (group && (group.children.length > 0 || (group.reports ?? []).length > 0)) {
      entries.push({ kind: "group", group });
    }
  }

  return entries;
}

/** Only Owner and Sales may start a sale. */
export function canStartSale(role: Role | null): boolean {
  return allowed(role, OWNER_SALES);
}

export type PhoneNav = {
  primary: NavLink[];
  groups: NavGroup[];
  links: NavLink[];
};

/** Phone keeps four text links; everything else lives under the More sheet. */
export function phoneNavForRole(role: Role | null): PhoneNav {
  if (role === null) return { primary: [], groups: [], links: [] };

  const entries = navEntriesForRole(role);
  const primarySet = new Set<string>(PHONE_PRIMARY_HREFS);

  const allLinks = entries.flatMap((entry) =>
    entry.kind === "link"
      ? [entry.link]
      : [...entry.group.children, ...(entry.group.reports ?? [])],
  );

  const customers = allLinks.find((link) => link.href === "/customers");
  const stock = allLinks.find((link) => link.href === "/stock");

  const primary: NavLink[] = [HOME];
  if (allowed(role, SALE_LINK.roles)) primary.push(SALE_LINK);
  if (customers) primary.push(customers);
  if (stock) primary.push({ ...stock, label: strings.nav.stock });

  const links = entries.flatMap((entry) =>
    entry.kind === "link" && !primarySet.has(entry.link.href)
      ? [entry.link]
      : [],
  );

  const groups: NavGroup[] = [];

  for (const entry of entries) {
    if (entry.kind !== "group") continue;

    const children = entry.group.children.filter(
      (child) => !primarySet.has(child.href),
    );
    const reports = (entry.group.reports ?? []).filter(
      (child) => !primarySet.has(child.href),
    );

    if (children.length === 0 && reports.length === 0) continue;

    groups.push({
      ...entry.group,
      children,
      ...(entry.group.reports ? { reports } : {}),
    });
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

  return matches.sort((a, b) => b.length - a.length)[0] ?? null;
}

export function allHrefs(entries: NavEntry[]): string[] {
  return entries.flatMap((entry) =>
    entry.kind === "link"
      ? [entry.link.href]
      : [
          ...entry.group.children.map((child) => child.href),
          ...(entry.group.reports ?? []).map((child) => child.href),
        ],
  );
}

/** The group that owns the current page, so it can open automatically. */
export function activeGroupId(
  entries: NavEntry[],
  pathname: string,
): string | null {
  const active = activeHrefFor(pathname, allHrefs(entries));
  if (!active) return null;

  const match = entries.find(
    (entry): entry is { kind: "group"; group: NavGroup } =>
      entry.kind === "group" &&
      [...entry.group.children, ...(entry.group.reports ?? [])].some(
        (child) => child.href === active,
      ),
  );

  return match?.group.id ?? null;
}

/** Accordion rule: opening a group closes the other one, clicking it again closes it. */
export function nextOpenGroup(
  current: string | null,
  groupId: string,
): string | null {
  return current === groupId ? null : groupId;
}
