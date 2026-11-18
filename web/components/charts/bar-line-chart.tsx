import {
  barGeometry,
  formatCompactNumber,
  hasChartData,
  lineGeometry,
  niceAxis,
  scaleLinear,
  seriesMaximum,
  xLabelIndices,
} from "@/lib/charts";
import { strings } from "@/lib/strings";

export type BarLinePoint = {
  label: string;
  bar: number | null;
  line?: number | null;
};

type BarLineChartProps = {
  points: readonly BarLinePoint[];
  barLabel: string;
  lineLabel: string;
  ariaLabel: string;
  height?: number;
  className?: string;
  formatBarValue?: (value: number) => string;
  formatLineValue?: (value: number) => string;
};

function total(values: ReadonlyArray<number | null | undefined>): number {
  return values.reduce<number>(
    (sum, value) =>
      typeof value === "number" && Number.isFinite(value) ? sum + value : sum,
    0,
  );
}

function HiddenTable({
  points,
  barLabel,
  lineLabel,
  ariaLabel,
  formatBarValue,
  formatLineValue,
}: {
  points: readonly BarLinePoint[];
  barLabel: string;
  lineLabel: string;
  ariaLabel: string;
  formatBarValue: (value: number) => string;
  formatLineValue: (value: number) => string;
}) {
  return (
    <table className="sr-only">
      <caption>{ariaLabel}</caption>
      <thead>
        <tr>
          <th scope="col">{strings.charts.label}</th>
          <th scope="col">{barLabel}</th>
          <th scope="col">{lineLabel}</th>
        </tr>
      </thead>
      <tbody>
        {points.map((point, index) => (
          <tr key={`${point.label}-${index}`}>
            <th scope="row">{point.label}</th>
            <td>
              {typeof point.bar === "number" && Number.isFinite(point.bar)
                ? formatBarValue(point.bar)
                : "—"}
            </td>
            <td>
              {typeof point.line === "number" && Number.isFinite(point.line)
                ? formatLineValue(point.line)
                : "—"}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * Daily sales bars with a gross-profit line on a shared axis. The SVG keeps a
 * fixed coordinate system and scales with its container through `w-full`.
 */
export function BarLineChart({
  points,
  barLabel,
  lineLabel,
  ariaLabel,
  height = 220,
  className = "",
  formatBarValue = formatCompactNumber,
  formatLineValue = formatCompactNumber,
}: BarLineChartProps) {
  const barValues = points.map((point) => point.bar);
  const lineValues = points.map((point) => point.line ?? null);

  if (!hasChartData(barValues, lineValues)) {
    return (
      <div className={className}>
        <div
          role="img"
          aria-label={`${ariaLabel}: ${strings.charts.noData}`}
          className="flex min-h-[10rem] items-center justify-center rounded-control border border-dashed border-line bg-page px-3 text-center text-small text-muted"
        >
          {strings.charts.noData}
        </div>
        <HiddenTable
          points={points}
          barLabel={barLabel}
          lineLabel={lineLabel}
          ariaLabel={ariaLabel}
          formatBarValue={formatBarValue}
          formatLineValue={formatLineValue}
        />
      </div>
    );
  }

  const width = 720;
  const padding = { top: 16, right: 12, bottom: 28, left: 56 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = Math.max(20, height - padding.top - padding.bottom);
  const axis = niceAxis(seriesMaximum(barValues, lineValues), 4);
  const bars = barGeometry(
    barValues.map((value) => value ?? 0),
    plotWidth,
    plotHeight,
  );
  const lineSegments = lineGeometry(
    lineValues,
    plotWidth,
    plotHeight,
    axis.maximum,
  );
  const labels = xLabelIndices(points.length, 5);
  const bandWidth = plotWidth / points.length;
  const barTotal = total(barValues);
  const lineTotal = total(lineValues);

  return (
    <div className={className}>
      <div className="mb-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-small text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="h-2 w-2 rounded-sm bg-chart-sales"
          />
          {barLabel}{" "}
          <span className="font-semibold tabular-nums text-ink">
            {formatBarValue(barTotal)}
          </span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="h-0.5 w-3 rounded-full bg-primary" />
          {lineLabel}{" "}
          <span className="font-semibold tabular-nums text-ink">
            {formatLineValue(lineTotal)}
          </span>
        </span>
      </div>

      <svg
        role="img"
        aria-label={ariaLabel}
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full"
      >
        {axis.ticks.map((tick) => {
          const y = padding.top + scaleLinear(tick, axis.maximum, plotHeight, 0);

          return (
            <g key={`tick-${tick}`}>
              <line
                x1={padding.left}
                x2={padding.left + plotWidth}
                y1={y}
                y2={y}
                className="stroke-row"
                strokeWidth={1}
              />
              <text
                x={padding.left - 6}
                y={y + 3}
                textAnchor="end"
                fontSize={11}
                className="fill-muted"
              >
                {formatBarValue(tick)}
              </text>
            </g>
          );
        })}

        {bars.map((bar, index) => {
          const point = points[index];

          return (
            <rect
              key={`bar-${point.label}-${index}`}
              x={padding.left + bar.x}
              y={padding.top + bar.y}
              width={bar.width}
              height={bar.height}
              rx={2}
              className="fill-chart-sales"
            >
              <title>
                {`${point.label}: ${barLabel} ${formatBarValue(barValues[index] ?? 0)}`}
              </title>
            </rect>
          );
        })}

        {lineSegments.map((segment, segmentIndex) => (
          <g key={`line-${segmentIndex}`}>
            <polyline
              points={segment
                .map((point) => `${padding.left + point.x},${padding.top + point.y}`)
                .join(" ")}
              fill="none"
              className="stroke-primary"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {segment.map((point, pointIndex) => (
              <circle
                key={`dot-${segmentIndex}-${pointIndex}`}
                cx={padding.left + point.x}
                cy={padding.top + point.y}
                r={2.5}
                className="fill-primary"
              />
            ))}
          </g>
        ))}

        {labels.map((index) => (
          <text
            key={`label-${points[index].label}-${index}`}
            x={padding.left + bandWidth * (index + 0.5)}
            y={height - 8}
            textAnchor="middle"
            fontSize={11}
            className="fill-muted"
          >
            {points[index].label}
          </text>
        ))}
      </svg>

      <HiddenTable
        points={points}
        barLabel={barLabel}
        lineLabel={lineLabel}
        ariaLabel={ariaLabel}
        formatBarValue={formatBarValue}
        formatLineValue={formatLineValue}
      />
    </div>
  );
}
