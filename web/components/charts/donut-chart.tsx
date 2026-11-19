import {
  donutArcLengths,
  formatCompactNumber,
  sharePercent,
} from "@/lib/charts";
import { strings } from "@/lib/strings";

export type DonutSegment = {
  label: string;
  value: number;
  color?: string;
};

type DonutChartProps = {
  segments: readonly DonutSegment[];
  ariaLabel: string;
  centerLabel: string;
  centerValue?: string;
  className?: string;
  formatValue?: (value: number) => string;
};

const defaultColors = [
  "var(--color-primary)",
  "var(--color-chart-mid)",
  "var(--color-chart-sales)",
];

/**
 * Three-segment collection donut. Each segment has a legend value and percent;
 * the arc lengths come from the pure helper so geometry is covered by tests.
 */
export function DonutChart({
  segments,
  ariaLabel,
  centerLabel,
  centerValue,
  className = "",
  formatValue = formatCompactNumber,
}: DonutChartProps) {
  const values = segments.map((segment) => segment.value);
  const total = values.reduce(
    (sum, value) =>
      Number.isFinite(value) && value > 0 ? sum + value : sum,
    0,
  );

  const hiddenTable = (
    <table className="sr-only">
      <caption>{ariaLabel}</caption>
      <thead>
        <tr>
          <th scope="col">{strings.charts.segment}</th>
          <th scope="col">{strings.charts.value}</th>
          <th scope="col">{strings.charts.share}</th>
        </tr>
      </thead>
      <tbody>
        {segments.map((segment, index) => (
          <tr key={`${segment.label}-${index}`}>
            <th scope="row">{segment.label}</th>
            <td>{formatValue(segment.value)}</td>
            <td>{`${Math.round(sharePercent(segment.value, total))}%`}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );

  if (!values.some((value) => Number.isFinite(value) && value > 0)) {
    return (
      <div className={className}>
        <div
          role="img"
          aria-label={`${ariaLabel}: ${strings.charts.noData}`}
          className="flex min-h-[10rem] items-center justify-center rounded-control border border-dashed border-line bg-page px-3 text-center text-small text-muted"
        >
          {strings.charts.noData}
        </div>
        {hiddenTable}
      </div>
    );
  }

  const size = 180;
  const center = size / 2;
  const radius = 70;
  const strokeWidth = 24;
  const circumference = 2 * Math.PI * radius;
  const arcs = donutArcLengths(values, radius);
  const arcsWithOffsets = arcs.map((length, index) => ({
    length,
    offset: arcs
      .slice(0, index)
      .reduce((sum, previousLength) => sum + previousLength, 0),
  }));

  return (
    <div className={className}>
      <div className="flex flex-wrap items-center gap-4">
        <svg
          role="img"
          aria-label={ariaLabel}
          viewBox={`0 0 ${size} ${size}`}
          className="h-auto w-full max-w-[11rem]"
        >
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            strokeWidth={strokeWidth}
            className="stroke-page"
          />
          {arcsWithOffsets.map(({ length, offset: currentOffset }, index) => {
            const segment = segments[index];

            if (length <= 0) {
              return null;
            }

            return (
              <circle
                key={`${segment.label}-${index}`}
                cx={center}
                cy={center}
                r={radius}
                fill="none"
                stroke={segment.color ?? defaultColors[index % defaultColors.length]}
                strokeWidth={strokeWidth}
                strokeDasharray={`${length} ${Math.max(0, circumference - length)}`}
                strokeDashoffset={-currentOffset}
                transform={`rotate(-90 ${center} ${center})`}
              >
                <title>
                  {`${segment.label}: ${formatValue(segment.value)} (${Math.round(
                    sharePercent(segment.value, total),
                  )}%)`}
                </title>
              </circle>
            );
          })}
          <text
            x={center}
            y={center - 4}
            textAnchor="middle"
            fontSize={18}
            fontWeight={700}
            className="fill-ink"
          >
            {centerValue ?? formatValue(total)}
          </text>
          <text
            x={center}
            y={center + 13}
            textAnchor="middle"
            fontSize={11}
            className="fill-muted"
          >
            {centerLabel}
          </text>
        </svg>

        <ul className="min-w-0 flex-1 space-y-1.5">
          {segments.map((segment, index) => {
            const percent = Math.round(sharePercent(segment.value, total));

            return (
              <li
                key={`${segment.label}-${index}`}
                className="flex min-w-0 items-center justify-between gap-3 text-small"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{
                      backgroundColor:
                        segment.color ??
                        defaultColors[index % defaultColors.length],
                    }}
                  />
                  <span className="truncate font-semibold text-ink">
                    {segment.label}
                  </span>
                </span>
                <span className="shrink-0 tabular-nums text-muted">
                  <span className="font-semibold text-ink">
                    {formatValue(segment.value)}
                  </span>{" "}
                  ({percent}%)
                </span>
              </li>
            );
          })}
        </ul>
      </div>

      {hiddenTable}
    </div>
  );
}
