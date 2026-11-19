import { describe, expect, it } from "vitest";
import {
  formatMarginPercent,
  marginInfo,
  marginPercent,
  marginTone,
} from "../lib/margin";

describe("margin math", () => {
  it("calculates margin on the selling price with integer math", () => {
    expect(marginPercent("100", "120")).toBe(16.67);
    expect(marginPercent("0.1", "0.3")).toBe(66.67);
    expect(marginPercent("100", "100")).toBe(0);
  });

  it("has no margin when cost, price or the price itself is unusable", () => {
    expect(marginPercent(null, "120")).toBeNull();
    expect(marginPercent("100", null)).toBeNull();
    expect(marginPercent("100", "0")).toBeNull();
    expect(marginPercent("100", "-1")).toBeNull();
    expect(marginPercent("bad", "120")).toBeNull();
  });
});

describe("margin warning thresholds", () => {
  it("uses amber below 5 percent and red below zero", () => {
    expect(marginTone(null)).toBe("warning");
    expect(marginTone(0)).toBe("warning");
    expect(marginTone(4.99)).toBe("warning");
    expect(marginTone(5)).toBe("normal");
    expect(marginTone(24)).toBe("normal");
    expect(marginTone(-0.01)).toBe("danger");
  });

  it("formats a rounded percent and a missing value as a dash", () => {
    expect(formatMarginPercent(24.4)).toBe("24%");
    expect(formatMarginPercent(16.67)).toBe("17%");
    expect(formatMarginPercent(null)).toBe("—");
    expect(marginInfo("100", "120")).toEqual({
      percent: 16.67,
      text: "17%",
      tone: "normal",
    });
    expect(marginInfo("", "120")).toBeNull();
  });
});
