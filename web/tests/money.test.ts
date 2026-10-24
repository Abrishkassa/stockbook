import { describe, expect, it } from "vitest";
import { formatEtb, formatEtbAmount, sumEtb } from "../lib/money";

describe("formatEtb", () => {
  it("formats zero with two decimals", () => {
    expect(formatEtb(0)).toBe("0.00 ETB");
  });

  it("adds thousands separators and two decimals", () => {
    expect(formatEtb(12000)).toBe("12,000.00 ETB");
  });

  it("accepts decimal strings from the API", () => {
    expect(formatEtb("1234.5")).toBe("1,234.50 ETB");
    expect(formatEtb("1234567.89")).toBe("1,234,567.89 ETB");
  });

  it("keeps negative values", () => {
    expect(formatEtb(-8000)).toBe("-8,000.00 ETB");
  });

  it("exposes the amount without the currency suffix", () => {
    expect(formatEtbAmount(12000)).toBe("12,000.00");
  });
});

describe("sumEtb", () => {
  it("adds money as integer cents", () => {
    expect(sumEtb(0.1, 0.2)).toBe("0.30 ETB");
    expect(sumEtb(100, 25.5)).toBe("125.50 ETB");
    expect(sumEtb(-10, 5)).toBe("-5.00 ETB");
  });
});
