import { describe, expect, it } from "vitest";
import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  MIN_PAGE_SIZE,
  pageAfterSearch,
  pageCount,
  pageItems,
  pageRangeText,
  pageSizeForHeight,
  paginate,
  TABLE_ROW_HEIGHT,
} from "../lib/pagination";

describe("shared pagination", () => {
  it("counts pages and never goes below one", () => {
    expect(pageCount(31, 10)).toBe(4);
    expect(pageCount(0, 10)).toBe(1);
    expect(pageCount(20, 10)).toBe(2);
  });

  it("writes the range text", () => {
    expect(pageRangeText(1, 10, 31)).toBe("Showing 1-10 of 31");
    expect(pageRangeText(4, 10, 31)).toBe("Showing 31-31 of 31");
    expect(pageRangeText(1, 10, 0)).toBe("Showing 0-0 of 0");
  });

  it("lists every page up to seven and adds ellipses after that", () => {
    expect(pageItems(1, 4)).toEqual([1, 2, 3, 4]);
    expect(pageItems(5, 12)).toEqual([
      1,
      "ellipsis",
      4,
      5,
      6,
      "ellipsis",
      12,
    ]);
    expect(pageItems(1, 12)).toEqual([1, 2, 3, 4, 5, "ellipsis", 12]);
    expect(pageItems(12, 12)).toEqual([
      1,
      "ellipsis",
      8,
      9,
      10,
      11,
      12,
    ]);
  });

  it("computes page size from available height, min 5 max 15 default 8", () => {
    expect(pageSizeForHeight(0)).toBe(DEFAULT_PAGE_SIZE);
    expect(pageSizeForHeight(TABLE_ROW_HEIGHT * 10)).toBe(10);
    expect(pageSizeForHeight(TABLE_ROW_HEIGHT * 2)).toBe(MIN_PAGE_SIZE);
    expect(pageSizeForHeight(TABLE_ROW_HEIGHT * 40)).toBe(MAX_PAGE_SIZE);
    expect(pageSizeForHeight(-20)).toBe(DEFAULT_PAGE_SIZE);
  });

  it("resets to page one only when the filter changes", () => {
    expect(pageAfterSearch(3, "cement", "cement")).toBe(3);
    expect(pageAfterSearch(3, "cement", "bag")).toBe(1);
  });

  it("slices the requested page and clamps an out-of-range page", () => {
    const rows = Array.from({ length: 23 }, (_, index) => index + 1);

    expect(paginate(rows, 2, 8)).toEqual({
      rows: [9, 10, 11, 12, 13, 14, 15, 16],
      page: 2,
      pageSize: 8,
      total: 23,
      totalPages: 3,
    });
    expect(paginate(rows, 99, 8).page).toBe(3);
    expect(paginate(rows, 99, 8).rows).toEqual([17, 18, 19, 20, 21, 22, 23]);
    expect(paginate([], 1, 8).totalPages).toBe(1);
  });
});
