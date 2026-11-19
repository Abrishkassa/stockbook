import { describe, expect, it } from "vitest";
import {
  barGeometry,
  donutArcLengths,
  formatCompactNumber,
  hasChartData,
  lineGeometry,
  niceAxis,
  scaleLinear,
  seriesMaximum,
  sharePercent,
  xLabelIndices,
} from "../lib/charts";

describe("formatCompactNumber", () => {
  it("formats small values without a suffix", () => {
    expect(formatCompactNumber(0)).toBe("0");
    expect(formatCompactNumber(950)).toBe("950");
    expect(formatCompactNumber(12.5)).toBe("12.5");
  });

  it("formats thousands and millions compactly", () => {
    expect(formatCompactNumber(1_000)).toBe("1k");
    expect(formatCompactNumber(1_500)).toBe("1.5k");
    expect(formatCompactNumber(12_345)).toBe("12.3k");
    expect(formatCompactNumber(1_250_000)).toBe("1.3M");
    expect(formatCompactNumber(12_500_000)).toBe("12.5M");
  });

  it("keeps signs and never prints NaN", () => {
    expect(formatCompactNumber(-1_500)).toBe("-1.5k");
    expect(formatCompactNumber(Number.NaN)).toBe("0");
    expect(formatCompactNumber(Number.POSITIVE_INFINITY)).toBe("0");
  });
});

describe("niceAxis", () => {
  it("returns a zero axis when there is no data", () => {
    expect(niceAxis(0)).toEqual({ maximum: 0, ticks: [0] });
    expect(niceAxis(-10)).toEqual({ maximum: 0, ticks: [0] });
    expect(niceAxis(Number.NaN)).toEqual({ maximum: 0, ticks: [0] });
  });

  it("rounds one large value up to a clean maximum", () => {
    const axis = niceAxis(12_345, 4);

    expect(axis.maximum).toBe(20_000);
    expect(axis.ticks).toEqual([0, 5_000, 10_000, 15_000, 20_000]);
  });

  it("keeps small decimal ticks clean", () => {
    const axis = niceAxis(1, 4);

    expect(axis.maximum).toBe(1);
    expect(axis.ticks).toEqual([0, 0.25, 0.5, 0.75, 1]);
  });

  it("handles one point and very large numbers", () => {
    const onePoint = niceAxis(7, 4);
    const large = niceAxis(1_000_000_000_000, 4);

    expect(onePoint.maximum).toBe(8);
    expect(onePoint.ticks).toEqual([0, 2, 4, 6, 8]);
    expect(large.maximum).toBeGreaterThanOrEqual(1_000_000_000_000);
    expect(large.ticks).toHaveLength(5);
    expect(large.ticks[0]).toBe(0);
    expect(large.ticks[4]).toBe(large.maximum);
  });
});

describe("seriesMaximum", () => {
  it("ignores null, missing, negative and non-finite values", () => {
    expect(
      seriesMaximum([null, 4, undefined, -9], [Number.NaN, 12, 3]),
    ).toBe(12);
    expect(seriesMaximum([], [null])).toBe(0);
  });
});

describe("hasChartData", () => {
  it("is false for empty, null or all-zero series", () => {
    expect(hasChartData([], [])).toBe(false);
    expect(hasChartData([0, null], [0, 0])).toBe(false);
  });

  it("is true when any real value exists", () => {
    expect(hasChartData([0, 5], [null, 0])).toBe(true);
    expect(hasChartData([0], [-2])).toBe(true);
  });
});

describe("scaleLinear", () => {
  it("maps a value between the domain and range", () => {
    expect(scaleLinear(0, 100, 50, 0)).toBe(50);
    expect(scaleLinear(50, 100, 50, 0)).toBe(25);
    expect(scaleLinear(100, 100, 50, 0)).toBe(0);
  });

  it("clamps values outside the domain and survives a zero domain", () => {
    expect(scaleLinear(150, 100, 50, 0)).toBe(0);
    expect(scaleLinear(-20, 100, 50, 0)).toBe(50);
    expect(scaleLinear(10, 0, 50, 0)).toBe(0);
    expect(scaleLinear(Number.NaN, 100, 50, 0)).toBe(0);
  });
});

describe("barGeometry", () => {
  it("returns no bars for empty or invalid plots", () => {
    expect(barGeometry([], 100, 50)).toEqual([]);
    expect(barGeometry([1], 0, 50)).toEqual([]);
    expect(barGeometry([1], 100, 0)).toEqual([]);
  });

  it("gives one point the full band", () => {
    expect(barGeometry([10], 100, 50)).toEqual([
      { x: 15, y: 0, width: 70, height: 50 },
    ]);
  });

  it("shares the width between points and scales their heights", () => {
    const bars = barGeometry([5, 10], 100, 50, 0.2);

    expect(bars[0]).toEqual({ x: 5, y: 25, width: 40, height: 25 });
    expect(bars[1]).toEqual({ x: 55, y: 0, width: 40, height: 50 });
  });

  it("keeps zero data flat and handles very large values", () => {
    const zeros = barGeometry([0, 0], 100, 50);
    const large = barGeometry([500_000_000_000, 1_000_000_000_000], 100, 50);

    expect(zeros).toEqual([
      { x: 7.5, y: 50, width: 35, height: 0 },
      { x: 57.5, y: 50, width: 35, height: 0 },
    ]);
    expect(large[0].height).toBeCloseTo(25);
    expect(large[1].height).toBe(50);
  });
});

describe("lineGeometry", () => {
  it("places points at band centres", () => {
    const segments = lineGeometry([0, 5, 10], 100, 50, 10);

    expect(segments).toHaveLength(1);
    expect(segments[0]).toHaveLength(3);
    expect(segments[0][0].x).toBeCloseTo(100 / 6);
    expect(segments[0][1].x).toBeCloseTo(50);
    expect(segments[0][2].x).toBeCloseTo(500 / 6);
    expect(segments[0][0].y).toBe(50);
    expect(segments[0][1].y).toBe(25);
    expect(segments[0][2].y).toBe(0);
  });

  it("breaks the line at a missing value", () => {
    const segments = lineGeometry([1, null, 2, 3], 100, 50, 3);

    expect(segments).toHaveLength(2);
    expect(segments[0]).toHaveLength(1);
    expect(segments[1]).toHaveLength(2);
  });

  it("returns nothing without a usable maximum", () => {
    expect(lineGeometry([1, 2], 100, 50, 0)).toEqual([]);
    expect(lineGeometry([], 100, 50, 10)).toEqual([]);
  });
});

describe("xLabelIndices", () => {
  it("labels every fifth day starting at zero", () => {
    expect(xLabelIndices(30, 5)).toEqual([0, 5, 10, 15, 20, 25]);
    expect(xLabelIndices(7, 5)).toEqual([0, 5]);
  });

  it("handles one point and no points", () => {
    expect(xLabelIndices(1, 5)).toEqual([0]);
    expect(xLabelIndices(0, 5)).toEqual([]);
  });
});

describe("donutArcLengths", () => {
  it("splits the circumference by value", () => {
    const lengths = donutArcLengths([1, 1, 2], 10);
    const circumference = 2 * Math.PI * 10;

    expect(lengths[0]).toBeCloseTo(circumference / 4);
    expect(lengths[1]).toBeCloseTo(circumference / 4);
    expect(lengths[2]).toBeCloseTo(circumference / 2);
    expect(lengths.reduce((sum, value) => sum + value, 0)).toBeCloseTo(
      circumference,
    );
  });

  it("returns zero arcs for zero data or an invalid radius", () => {
    expect(donutArcLengths([0, 0, 0], 10)).toEqual([0, 0, 0]);
    expect(donutArcLengths([1, 2], 0)).toEqual([0, 0]);
  });

  it("handles very large values", () => {
    const lengths = donutArcLengths([1_000_000_000, 3_000_000_000], 10);

    expect(lengths[0]).toBeCloseTo((2 * Math.PI * 10) / 4);
    expect(lengths[1]).toBeCloseTo((2 * Math.PI * 10) * 0.75);
  });
});

describe("sharePercent", () => {
  it("returns a safe percentage", () => {
    expect(sharePercent(1, 4)).toBe(25);
    expect(sharePercent(3, 4)).toBe(75);
    expect(sharePercent(1, 0)).toBe(0);
    expect(sharePercent(Number.NaN, 4)).toBe(0);
  });
});
