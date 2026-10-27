import { describe, expect, it } from "vitest";
import {
  addisDateRange,
  addisToday,
  formatAddisDate,
  formatAddisDateTime,
  formatAddisShortDate,
} from "../lib/dates";

describe("addisToday", () => {
  it("stays on the same Addis day before 21:00 UTC", () => {
    expect(addisToday(new Date("2026-10-24T20:59:00Z"))).toBe("2026-10-24");
  });

  it("rolls to the next Addis day at 21:00 UTC", () => {
    expect(addisToday(new Date("2026-10-24T21:00:00Z"))).toBe("2026-10-25");
  });

  it("handles a UTC morning as the same Addis day", () => {
    expect(addisToday(new Date("2026-10-24T00:00:00Z"))).toBe("2026-10-24");
  });
});

describe("formatAddisDate", () => {
  it("formats a report date without shifting the day", () => {
    expect(formatAddisDate("2026-10-24")).toBe("24 Oct 2026");
  });
});

describe("formatAddisShortDate", () => {
  it("formats a day and month for the seven-day strip", () => {
    expect(formatAddisShortDate("2026-10-24")).toBe("24 Oct");
  });
});

describe("formatAddisDateTime", () => {
  it("formats an audit timestamp in Addis time", () => {
    expect(formatAddisDateTime("2026-10-24T21:05:00Z")).toBe(
      "25 Oct 2026, 00:05",
    );
  });
});

describe("addisDateRange", () => {
  it("returns the last seven Addis dates oldest first", () => {
    expect(addisDateRange("2026-10-25", 7)).toEqual([
      "2026-10-19",
      "2026-10-20",
      "2026-10-21",
      "2026-10-22",
      "2026-10-23",
      "2026-10-24",
      "2026-10-25",
    ]);
  });

  it("crosses a month boundary without host time-zone drift", () => {
    expect(addisDateRange("2026-03-02", 3)).toEqual([
      "2026-02-28",
      "2026-03-01",
      "2026-03-02",
    ]);
  });

  it("rejects a non-positive length", () => {
    expect(() => addisDateRange("2026-10-25", 0)).toThrow(
      "positive integer",
    );
  });
});
