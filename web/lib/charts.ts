export type Axis = {
  maximum: number;
  ticks: number[];
};

export type BarGeometry = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type Point = {
  x: number;
  y: number;
};

function round(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function trimTrailingZeros(value: string): string {
  return value.includes(".") ? value.replace(/\.?0+$/, "") : value;
}

/**
 * Compact chart text: 0, 950, 1.2k, 12.3k, 1.3M. Negative amounts keep their sign.
 * Non-finite input becomes "0" so a broken API value never prints NaN on a chart.
 */
export function formatCompactNumber(value: number): string {
  if (!Number.isFinite(value)) {
    return "0";
  }

  const sign = value < 0 ? "-" : "";
  const absolute = Math.abs(value);

  if (absolute < 1_000) {
    return `${sign}${trimTrailingZeros(round(absolute, 2).toFixed(2))}`;
  }

  if (absolute < 1_000_000) {
    return `${sign}${trimTrailingZeros(round(absolute / 1_000, 1).toFixed(1))}k`;
  }

  return `${sign}${trimTrailingZeros(round(absolute / 1_000_000, 1).toFixed(1))}M`;
}

/**
 * A rounded axis maximum that is divisible by the number of intervals. The ticks
 * include zero and end exactly at the maximum, so bar and line scales agree.
 */
export function niceAxis(maxValue: number, tickCount = 4): Axis {
  const intervals = Math.max(1, Math.floor(tickCount));

  if (!Number.isFinite(maxValue) || maxValue <= 0) {
    return { maximum: 0, ticks: [0] };
  }

  const roughStep = maxValue / intervals;
  const magnitude = 10 ** Math.floor(Math.log10(roughStep));
  const normalized = roughStep / magnitude;
  const niceStep =
    normalized <= 1
      ? 1
      : normalized <= 2
        ? 2
        : normalized <= 2.5
          ? 2.5
          : normalized <= 5
            ? 5
            : 10;
  const step = niceStep * magnitude;
  const decimals = Math.min(
    12,
    Math.max(0, -Math.floor(Math.log10(step)) + 1),
  );
  const maximum = round(step * intervals, decimals);
  const ticks = Array.from({ length: intervals + 1 }, (_, index) =>
    round(step * index, decimals),
  );

  return { maximum, ticks };
}

/** The largest finite, non-negative value across one or more chart series. */
export function seriesMaximum(
  ...series: ReadonlyArray<ReadonlyArray<number | null | undefined>>
): number {
  let maximum = 0;

  for (const values of series) {
    for (const value of values) {
      if (
        typeof value === "number" &&
        Number.isFinite(value) &&
        value > maximum
      ) {
        maximum = value;
      }
    }
  }

  return maximum;
}

/** True when at least one point is a real, non-zero value. */
export function hasChartData(
  ...series: ReadonlyArray<ReadonlyArray<number | null | undefined>>
): boolean {
  return series.some((values) =>
    values.some(
      (value) =>
        typeof value === "number" &&
        Number.isFinite(value) &&
        value !== 0,
    ),
  );
}

/**
 * Maps a value into a range. Chart maths uses rangeStart = plotHeight and
 * rangeEnd = 0, so a larger value sits higher on the screen. Values outside the
 * domain are clamped instead of drawing outside the plot.
 */
export function scaleLinear(
  value: number,
  domainMaximum: number,
  rangeStart: number,
  rangeEnd: number,
): number {
  if (
    !Number.isFinite(value) ||
    !Number.isFinite(domainMaximum) ||
    domainMaximum <= 0
  ) {
    return rangeEnd;
  }

  const clamped = Math.min(Math.max(value, 0), domainMaximum);
  return rangeStart + (clamped / domainMaximum) * (rangeEnd - rangeStart);
}

/**
 * Bar geometry in plot coordinates. Every bar shares one band; a single point
 * gets the full plot width so a one-day chart still reads clearly.
 */
export function barGeometry(
  values: readonly number[],
  plotWidth: number,
  plotHeight: number,
  gapRatio = 0.3,
): BarGeometry[] {
  if (
    values.length === 0 ||
    !Number.isFinite(plotWidth) ||
    !Number.isFinite(plotHeight) ||
    plotWidth <= 0 ||
    plotHeight <= 0
  ) {
    return [];
  }

  const maximum = seriesMaximum(values);
  const bandWidth = plotWidth / values.length;
  const gap = Math.min(Math.max(gapRatio, 0), 0.9);
  const barWidth = bandWidth * (1 - gap);

  return values.map((value, index) => {
    const height =
      maximum > 0
        ? (Math.min(Math.max(Number.isFinite(value) ? value : 0, 0), maximum) /
            maximum) *
          plotHeight
        : 0;

    return {
      x: bandWidth * index + (bandWidth - barWidth) / 2,
      y: plotHeight - height,
      width: barWidth,
      height,
    };
  });
}

/**
 * Line points split into contiguous segments. A null value breaks the line so a
 * missing day never looks like a measured zero.
 */
export function lineGeometry(
  values: ReadonlyArray<number | null | undefined>,
  plotWidth: number,
  plotHeight: number,
  maximum: number,
): Point[][] {
  if (
    values.length === 0 ||
    !Number.isFinite(plotWidth) ||
    !Number.isFinite(plotHeight) ||
    plotWidth <= 0 ||
    plotHeight <= 0 ||
    !Number.isFinite(maximum) ||
    maximum <= 0
  ) {
    return [];
  }

  const bandWidth = plotWidth / values.length;
  const segments: Point[][] = [];
  let current: Point[] = [];

  values.forEach((value, index) => {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      if (current.length > 0) {
        segments.push(current);
        current = [];
      }
      return;
    }

    current.push({
      x: bandWidth * (index + 0.5),
      y: scaleLinear(value, maximum, plotHeight, 0),
    });
  });

  if (current.length > 0) {
    segments.push(current);
  }

  return segments;
}

/** X labels every `step` days, always starting at day zero. */
export function xLabelIndices(length: number, step = 5): number[] {
  if (!Number.isFinite(length) || length <= 0) {
    return [];
  }

  const every = Math.max(1, Math.floor(step));
  const indices: number[] = [];

  for (let index = 0; index < length; index += every) {
    indices.push(index);
  }

  return indices;
}

/**
 * Arc length for each donut segment. Values are treated as non-negative; the
 * returned lengths add up to the circumference when there is data.
 */
export function donutArcLengths(
  values: readonly number[],
  radius: number,
): number[] {
  const safeValues = values.map((value) =>
    Number.isFinite(value) && value > 0 ? value : 0,
  );
  const total = safeValues.reduce((sum, value) => sum + value, 0);

  if (total <= 0 || !Number.isFinite(radius) || radius <= 0) {
    return safeValues.map(() => 0);
  }

  const circumference = 2 * Math.PI * radius;
  return safeValues.map((value) => (value / total) * circumference);
}

/** Percent of a total, safe when the total is zero or missing. */
export function sharePercent(value: number, total: number): number {
  if (
    !Number.isFinite(value) ||
    !Number.isFinite(total) ||
    total <= 0
  ) {
    return 0;
  }

  return (Math.max(value, 0) / total) * 100;
}
