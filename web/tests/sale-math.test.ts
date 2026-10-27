import { describe, expect, it } from "vitest";
import {
  baseQuantityMilli,
  divideRoundAwayFromZero,
  formatCentsEtb,
  formatQuantityMilli,
  lineTotalCents,
  parseBalance,
  parseFactor,
  stockLeftMilli,
} from "../lib/sale-math";

describe("lineTotalCents", () => {
  it("multiplies decimal quantities without floating point drift", () => {
    expect(lineTotalCents("1.005", "1")).toBe(101n);
    expect(lineTotalCents("0.1", "0.2")).toBe(2n);
    expect(lineTotalCents("2.345", "10")).toBe(2345n);
  });

  it("rounds a tie away from zero like the backend", () => {
    expect(lineTotalCents("3", "333.3333")).toBe(100_000n);
    expect(lineTotalCents("1.5", "0.03")).toBe(5n);
  });

  it("rejects values with too many decimal places", () => {
    expect(lineTotalCents("1.2345", "1")).toBeNull();
    expect(lineTotalCents("1", "1.23456")).toBeNull();
    expect(lineTotalCents("", "1")).toBeNull();
    expect(lineTotalCents("1", "-1")).toBeNull();
  });
});

describe("baseQuantityMilli", () => {
  it("converts selling units to base thousandths", () => {
    expect(baseQuantityMilli("40", 50)).toBe(2_000_000n);
    expect(baseQuantityMilli("1.005", 1)).toBe(1005n);
  });

  it("rounds converted base quantities to three decimals", () => {
    expect(baseQuantityMilli("0.333", 1.44)).toBe(480n);
  });

  it("rejects a zero or invalid factor", () => {
    expect(baseQuantityMilli("1", 0)).toBeNull();
    expect(baseQuantityMilli("1", "1.1234567")).toBeNull();
  });
});

describe("stockLeftMilli", () => {
  it("shows the remaining quantity in the selected unit", () => {
    // 1850 kg minus 40 bags of 50 kg is -3 bags.
    expect(stockLeftMilli(1850, 2_000_000n, 50)).toBe(-3000n);
    // 85.6 m2 minus 3 boxes of 1.44 m2 is 56.444 boxes.
    expect(stockLeftMilli(85.6, 4320n, 1.44)).toBe(56_444n);
  });

  it("accepts a negative balance", () => {
    expect(parseBalance("-20.5")).toBe(-20_500n);
    expect(stockLeftMilli("-20.5", 0n, 50)).toBe(-410n);
  });

  it("rejects a broken factor", () => {
    expect(stockLeftMilli(10, 0n, 0)).toBeNull();
    expect(parseFactor(1.2)).toBe(1_200_000n);
  });
});

describe("divideRoundAwayFromZero", () => {
  it("rounds positive and negative ties outward", () => {
    expect(divideRoundAwayFromZero(1500n, 1000n)).toBe(2n);
    expect(divideRoundAwayFromZero(-1500n, 1000n)).toBe(-2n);
    expect(divideRoundAwayFromZero(-1400n, 1000n)).toBe(-1n);
  });

  it("refuses a zero divisor", () => {
    expect(() => divideRoundAwayFromZero(1n, 0n)).toThrow();
  });
});

describe("formatting", () => {
  it("formats cents with two decimals and thousands separators", () => {
    expect(formatCentsEtb(500_000n)).toBe("5,000.00 ETB");
    expect(formatCentsEtb(-5n)).toBe("-0.05 ETB");
    expect(formatCentsEtb(0n)).toBe("0.00 ETB");
  });

  it("formats base thousandths without trailing zeros", () => {
    expect(formatQuantityMilli(-3000n)).toBe("-3");
    expect(formatQuantityMilli(56_444n)).toBe("56.444");
    expect(formatQuantityMilli(0n)).toBe("0");
  });
});
