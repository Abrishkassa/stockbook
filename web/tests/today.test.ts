import { describe, expect, it } from "vitest";
import type { DailySummary, InvoiceListItem } from "../lib/api/types";
import {
  buildDayStrip,
  lastSaleFromInvoices,
  recentInvoices,
  todayFromResults,
} from "../lib/today";

function summary(
  date: string,
  totalSales: number,
  collections: number,
): DailySummary {
  return {
    date,
    timeZone: "Africa/Addis_Ababa",
    dayStartUtc: `${date}T21:00:00Z`,
    dayEndUtc: `${date}T20:59:59Z`,
    cashSales: totalSales,
    creditSales: 0,
    totalSales,
    voids: 0,
    netSales: totalSales,
    collections,
    collectionsByMethod:
      collections > 0 ? [{ method: "Cash", amount: collections }] : [],
    paymentVoids: 0,
    netCollections: collections,
    totalOwed: 0,
    overdue: 0,
    customerCredit: 0,
    aging: {
      days0To30: 0,
      days31To60: 0,
      days61To90: 0,
      over90: 0,
    },
    lowStock: [],
    adjustments: [],
  };
}

function invoice(id: string, voided: boolean): InvoiceListItem {
  return {
    id,
    number: `INV-${id}`,
    issuedAt: "2026-10-24T12:00:00Z",
    type: "Cash",
    customerId: null,
    customerName: null,
    dueDate: null,
    total: 100,
    paymentMethod: "Cash",
    receivingAccountId: null,
    receivingAccountName: null,
    paymentReference: null,
    voided,
    voidedAt: null,
    voidReason: null,
    createdByUserId: null,
    createdByName: null,
    voidedByUserId: null,
  };
}

describe("buildDayStrip", () => {
  it("keeps the page data when one day's summary call fails", () => {
    const dates = ["2026-10-23", "2026-10-24", "2026-10-25"];
    const results: PromiseSettledResult<DailySummary>[] = [
      { status: "fulfilled", value: summary(dates[0], 100, 40) },
      { status: "rejected", reason: new Error("backend unavailable") },
      { status: "fulfilled", value: summary(dates[2], 300, 120) },
    ];

    expect(buildDayStrip(dates, results)).toEqual([
      { date: dates[0], sales: 100, collected: 40 },
      { date: dates[1], sales: null, collected: null },
      { date: dates[2], sales: 300, collected: 120 },
    ]);
  });

  it("leaves today's tiles without numbers when today's call fails", () => {
    const dates = ["2026-10-24", "2026-10-25"];
    const results: PromiseSettledResult<DailySummary>[] = [
      { status: "fulfilled", value: summary(dates[0], 100, 40) },
      { status: "rejected", reason: new Error("backend unavailable") },
    ];

    expect(todayFromResults(dates, results)).toBeNull();
  });
});

describe("lastSaleFromInvoices", () => {
  it("skips a voided invoice and picks the newest real sale", () => {
    const voided = invoice("newest", true);
    const real = invoice("older", false);

    expect(lastSaleFromInvoices([voided, real])?.id).toBe("older");
  });
});

describe("recentInvoices", () => {
  it("keeps voided invoices visible in Recent activity", () => {
    const voided = invoice("newest", true);
    const real = invoice("older", false);

    expect(recentInvoices([voided, real], 2).map((item) => item.id)).toEqual([
      "newest",
      "older",
    ]);
  });
});
