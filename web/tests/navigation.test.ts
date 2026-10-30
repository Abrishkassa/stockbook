import { describe, expect, it } from "vitest";
import {
  navEntriesForRole,
  phoneNavForRole,
  type NavEntry,
} from "../lib/navigation";
import { ROLES } from "../lib/roles";

type Shape = {
  links: string[];
  groups: { label: string; children: string[] }[];
};

function shape(entries: NavEntry[]): Shape {
  return {
    links: entries
      .filter((entry) => entry.kind === "link")
      .map((entry) => (entry.kind === "link" ? entry.link.label : "")),
    groups: entries
      .filter((entry) => entry.kind === "group")
      .map((entry) =>
        entry.kind === "group"
          ? {
              label: entry.group.label,
              children: entry.group.children.map((child) => child.label),
            }
          : { label: "", children: [] },
      ),
  };
}

describe("role-aware navigation", () => {
  it("gives the owner every screen", () => {
    expect(shape(navEntriesForRole(ROLES.owner))).toEqual({
      links: [
        "Home",
        "Sale",
        "Collections",
        "Invoices",
        "Payments",
        "Customers",
      ],
      groups: [
        {
          label: "Stock",
          children: ["Add product", "Product list", "Receive stock", "Adjust stock"],
        },
        {
          label: "Stock reports",
          children: ["Stock balance", "Movements", "Bin card"],
        },
        { label: "Settings", children: ["Users", "Accounts"] },
      ],
    });
  });

  it("keeps Sales out of payments and settings", () => {
    expect(shape(navEntriesForRole(ROLES.sales))).toEqual({
      links: ["Home", "Sale", "Collections", "Invoices", "Customers"],
      groups: [
        { label: "Stock", children: ["Product list"] },
        { label: "Stock reports", children: ["Stock balance", "Bin card"] },
      ],
    });
  });

  it("keeps the Accountant out of selling and settings", () => {
    expect(shape(navEntriesForRole(ROLES.accountant))).toEqual({
      links: ["Home", "Collections", "Invoices", "Payments", "Customers"],
      groups: [
        { label: "Stock", children: ["Product list"] },
        {
          label: "Stock reports",
          children: ["Stock balance", "Movements", "Bin card"],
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
          children: ["Add product", "Product list", "Receive stock", "Adjust stock"],
        },
        {
          label: "Stock reports",
          children: ["Stock balance", "Movements", "Bin card"],
        },
      ],
    });
  });

  it("never shows Warehouse prices, customers or invoices", () => {
    const entries = navEntriesForRole(ROLES.warehouse);
    const labels = [
      ...entries.flatMap((entry) =>
        entry.kind === "link"
          ? [entry.link.label]
          : entry.group.children.map((child) => child.label),
      ),
    ].join(" ");

    expect(labels).not.toMatch(/customers|invoices|payments|price|cost|sale/i);
  });

  it("shows nothing without a role", () => {
    expect(navEntriesForRole(null)).toEqual([]);
    expect(phoneNavForRole(null)).toEqual({
      primary: [],
      groups: [],
      links: [],
    });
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
    expect(nav.links.map((link) => link.label)).toEqual([
      "Collections",
      "Invoices",
      "Payments",
    ]);
    expect(
      nav.groups.map((group) => ({
        label: group.label,
        children: group.children.map((child) => child.label),
      })),
    ).toEqual([
      { label: "Stock", children: ["Add product", "Receive stock", "Adjust stock"] },
      {
        label: "Stock reports",
        children: ["Stock balance", "Movements", "Bin card"],
      },
      { label: "Settings", children: ["Users", "Accounts"] },
    ]);
  });

  it("filters the bar and the sheet by role", () => {
    const nav = phoneNavForRole(ROLES.warehouse);

    expect(nav.primary.map((link) => link.label)).toEqual(["Home", "Stock"]);
    expect(nav.links).toEqual([]);
    expect(nav.groups.map((group) => group.label)).toEqual([
      "Stock",
      "Stock reports",
    ]);
  });
});
