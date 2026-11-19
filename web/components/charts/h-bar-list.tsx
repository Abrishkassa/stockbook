import {
  formatCompactNumber,
  hasChartData,
  sharePercent,
} from "@/lib/charts";
import { strings } from "@/lib/strings";

export type HBarItem = {
  label: string;
  value: number;
  secondary?: string;
  color?: string;
};

type HBarListProps = {
  items: readonly HBarItem[];
  ariaLabel: string;
  secondaryHeading?: string;
  className?: string;
  formatValue?: (value: number) => string;
};

/**
 * Compact horizontal bars for rankings such as top products by gross profit.
 * Bars share the largest value, while the value and secondary label stay as
 * readable text so the chart never depends on color alone.
 */
export function HBarList({
  items,
  ariaLabel,
  secondaryHeading = strings.charts.detail,
  className = "",
  formatValue = formatCompactNumber,
}: HBarListProps) {
  const values = items.map((item) => item.value);
  const maximum = Math.max(0, ...values.filter(Number.isFinite));

  const hiddenTable = (
    <table className="sr-only">
      <caption>{ariaLabel}</caption>
      <thead>
        <tr>
          <th scope="col">{strings.charts.item}</th>
          <th scope="col">{strings.charts.value}</th>
          <th scope="col">{secondaryHeading}</th>
        </tr>
      </thead>
      <tbody>
        {items.map((item, index) => (
          <tr key={`${item.label}-${index}`}>
            <th scope="row">{item.label}</th>
            <td>{formatValue(item.value)}</td>
            <td>{item.secondary ?? "—"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );

  if (!hasChartData(values) || maximum <= 0) {
    return (
      <div className={className}>
        <div
          role="img"
          aria-label={`${ariaLabel}: ${strings.charts.noData}`}
          className="flex min-h-[8rem] items-center justify-center rounded-control border border-dashed border-line bg-page px-3 text-center text-small text-muted"
        >
          {strings.charts.noData}
        </div>
        {hiddenTable}
      </div>
    );
  }

  return (
    <div className={className}>
      <div role="img" aria-label={ariaLabel} className="space-y-2.5">
        {items.map((item, index) => {
          const width = sharePercent(item.value, maximum);

          return (
            <div key={`${item.label}-${index}`}>
              <div className="flex min-w-0 items-baseline justify-between gap-3 text-small">
                <span
                  title={item.label}
                  className="truncate font-semibold text-ink"
                >
                  {item.label}
                </span>
                <span className="shrink-0 font-bold tabular-nums text-ink">
                  {formatValue(item.value)}
                </span>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-page">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${Math.max(0, Math.min(width, 100))}%`,
                    backgroundColor: item.color ?? "var(--color-primary)",
                  }}
                />
              </div>
              {item.secondary ? (
                <p className="mt-0.5 text-small text-muted">{item.secondary}</p>
              ) : null}
            </div>
          );
        })}
      </div>

      {hiddenTable}
    </div>
  );
}
