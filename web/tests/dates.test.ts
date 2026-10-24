import { describe, expect, it } from "vitest";
import { addisToday, formatAddisDate } from "../lib/dates";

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
