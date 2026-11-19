import { describe, expect, it } from "vitest";
import {
  activeGroupId,
  canStartSale,
  navEntriesForRole,
  nextOpenGroup,
  phoneNavForRole,
  type NavEntry,
} from "../lib/navigation";
import { ROLES } from "../lib/roles";

type Shape = {
  links: string[];
  groups: { label: string; children: string[]; reports: string[] }[];
};

function shape(entries: NavEntry[]): Shape {
  return {
    links: entries.flatMap((entry) =>
      entry.kind === "link" ? [entry.link.label] : [],
    ),
    groups: entries.flatMap((entry) =>
      entry.kind === "group"
        ? [
            {
              label: entry.group.label,
              children: entry.group.children.map((child) => child.label),
              reports: (entry.group.reports ?? []).map((child) => child.label),
            },
          ]
        : [],
    ),
  };
}

function allLabels(role: (typeof ROLES)[keyof typeof ROLES]): string[] {
  const entries = navEntriesForRole(role);
  return entries.flatMap((entry) =>
    entry.kind === "link"
      ? [entry.link.label]
      : [
          entry.group.label,
          ...entry.group.children.map((child) => child.label),
          ...(entry.group.reports ?? []).map((child) => child.label),
        ],
  );
}

describe("role-aware navigation", () => {
  it("gives the owner every screen", () => {
    expect(shape(navEntriesForRole(ROLES.owner))).toEqual({
      links: ["Home"],
      groups: [
        { label: "Sales", children: ["Invoices", "Customers"], reports: [] },
        { label: "Money", children: ["Collections", "Payments"], reports: [] },
        {
          label: "Stock",
          children: [
            "Products",
            "Add product",
            "Receive stock",
            "Adjust stock",
            "Price list",
            "Pending costs",
          ],
          reports: ["Stock balance", "Movements", "Bin card", "Profit"],
        },
        {
          label: "Settings",
          children: ["Users", "Receiving accounts"],
          reports: [],
        },
      ],
    });
  });

  it("keeps Sales to sales, collections and read-only stock", () => {
    expect(shape(navEntriesForRole(ROLES.sales))).toEqual({
      links: ["Home"],
      groups: [
        { label: "Sales", children: ["Invoices", "Customers"], reports: [] },
        { label: "Money", children: ["Collections"], reports: [] },
        {
          label: "Stock",
          children: ["Products", "Price list"],
          reports: ["Stock balance", "Bin card"],
        },
      ],
    });
  });

  it("keeps the Accountant out of selling and settings", () => {
    expect(shape(navEntriesForRole(ROLES.accountant))).toEqual({
      links: ["Home"],
      groups: [
        { label: "Sales", children: ["Invoices", "Customers"], reports: [] },
        { label: "Money", children: ["Collections", "Payments"], reports: [] },
        {
          label: "Stock",
          children: ["Products", "Price list", "Pending costs"],
          reports: ["Stock balance", "Movements", "Bin card"],
        },
      ],
    });
  });

  it("keeps Warehouse to home, stock and stock reports", () => {
    expect(shape(navEntriesForRole(ROLES.warehouse))).toEqual({
      links: ["Home"],
      groups: [
        {
          label: "Stock",
          children: ["Products", "Add product", "Receive stock", "Adjust stock"],
          reports: ["Stock balance", "Movements", "Bin card"],
        },
      ],
    });
  });

  it("allows only Owner and Sales to start a sale", () => {
    expect(canStartSale(ROLES.owner)).toBe(true);
    expect(canStartSale(ROLES.sales)).toBe(true);
    expect(canStartSale(ROLES.warehouse)).toBe(false);
    expect(canStartSale(ROLES.accountant)).toBe(false);
    expect(canStartSale(null)).toBe(false);
  });

  it("never shows Warehouse sales or money screens", () => {
    const labels = allLabels(ROLES.warehouse).join(" ");

    expect(labels).not.toMatch(/sale|customers|invoices|payments|collections|money/i);
  });

  it("never shows Sales payments or settings", () => {
    const labels = allLabels(ROLES.sales).join(" ");

    expect(labels).not.toMatch(/payments|settings|users|receiving accounts/i);
  });

  it("never shows the Accountant a way to sell or open settings", () => {
    const labels = allLabels(ROLES.accountant).join(" ");

    expect(labels).not.toMatch(/new sale|settings|users|receiving accounts/i);
    expect(canStartSale(ROLES.accountant)).toBe(false);
  });

  it("shows nothing without a role", () => {
    expect(navEntriesForRole(null)).toEqual([]);
    expect(phoneNavForRole(null)).toEqual({
      primary: [],
      groups: [],
      links: [],
    });
  });

  it("maps price list, pending costs and profit to the allowed roles", () => {
    expect(allLabels(ROLES.owner)).toEqual(
      expect.arrayContaining(["Price list", "Pending costs", "Profit"]),
    );
    expect(allLabels(ROLES.accountant)).toEqual(
      expect.arrayContaining(["Price list", "Pending costs"]),
    );
    expect(allLabels(ROLES.accountant)).not.toContain("Profit");
    expect(allLabels(ROLES.sales)).toContain("Price list");
    expect(allLabels(ROLES.sales)).not.toContain("Pending costs");
    expect(allLabels(ROLES.sales)).not.toContain("Profit");

    for (const role of [ROLES.sales, ROLES.warehouse]) {
      expect(allLabels(role).join(" ")).not.toMatch(/cost|profit|margin/i);
    }
    expect(allLabels(ROLES.warehouse)).not.toContain("Price list");
    expect(allLabels(ROLES.warehouse)).not.toContain("Pending costs");
    expect(allLabels(ROLES.warehouse)).not.toContain("Profit");
  });
});

describe("accordion", () => {
  const owner = navEntriesForRole(ROLES.owner);

  it("opens the group that owns the current page", () => {
    expect(activeGroupId(owner, "/stock/movements")).toBe("stock");
    expect(activeGroupId(owner, "/stock/balance")).toBe("stock");
    expect(activeGroupId(owner, "/invoices")).toBe("sales");
    expect(activeGroupId(owner, "/payments")).toBe("money");
    expect(activeGroupId(owner, "/settings/users")).toBe("settings");
    expect(activeGroupId(owner, "/")).toBeNull();
  });

  it("keeps at most one group open", () => {
    expect(nextOpenGroup(null, "money")).toBe("money");
    expect(nextOpenGroup("money", "money")).toBeNull();
    expect(nextOpenGroup("money", "stock")).toBe("stock");
    expect(nextOpenGroup("stock", "sales")).toBe("sales");
  });
});

describe("navigation vocabulary", () => {
  it("says Products and Movements, never item or Movement register", () => {
    for (const role of Object.values(ROLES)) {
      const labels = allLabels(role);
      const text = labels.join(" ");

      expect(text).not.toMatch(/\bitem(s)?\b/i);
      expect(text).not.toMatch(/movement register/i);
      expect(text).not.toMatch(/product list/i);
    }

    const ownerLabels = allLabels(ROLES.owner);
    expect(ownerLabels).toContain("Products");
    expect(ownerLabels).toContain("Movements");
    expect(ownerLabels).toContain("Stock balance");
    expect(ownerLabels).toContain("Bin card");
  });
});

describe("phone more-sheet grouping", () => {
  it("keeps four text links in the bar and groups the rest", () => {
    const nav = phoneNavForRole(ROLES.owner);

    expect(nav.primary.map((link) => link.label)).toEqual([
      "Home",
      "Sale",
      "Customers",
      "Stock",
    ]);
    expect(nav.links).toEqual([]);
    expect(
      nav.groups.map((group) => ({
        label: group.label,
        children: group.children.map((child) => child.label),
        reports: (group.reports ?? []).map((child) => child.label),
      })),
    ).toEqual([
      { label: "Sales", children: ["Invoices"], reports: [] },
      { label: "Money", children: ["Collections", "Payments"], reports: [] },
      {
        label: "Stock",
        children: [
          "Add product",
          "Receive stock",
          "Adjust stock",
          "Price list",
          "Pending costs",
        ],
        reports: ["Stock balance", "Movements", "Bin card", "Profit"],
      },
      {
        label: "Settings",
        children: ["Users", "Receiving accounts"],
        reports: [],
      },
    ]);
  });

  it("filters the bar and the sheet by role", () => {
    const warehouse = phoneNavForRole(ROLES.warehouse);
    expect(warehouse.primary.map((link) => link.label)).toEqual([
      "Home",
      "Stock",
    ]);
    expect(warehouse.groups.map((group) => group.label)).toEqual(["Stock"]);

    const sales = phoneNavForRole(ROLES.sales);
    expect(sales.primary.map((link) => link.label)).toEqual([
      "Home",
      "Sale",
      "Customers",
      "Stock",
    ]);
    expect(sales.groups.map((group) => group.label)).toEqual([
      "Sales",
      "Money",
      "Stock",
    ]);
  });
});
