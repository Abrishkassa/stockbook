import {
  formatAddisDate,
  formatAddisShortDate,
} from "@/lib/dates";
import { formatEtbAmount } from "@/lib/money";
import { fmt } from "@/lib/i18n";
import { getRequestI18n } from "@/lib/i18n/server";
import type { DayStrip } from "@/lib/today";

type LastSevenDaysProps = {
  days: DayStrip[];
  lastSaleDate: string | null;
};

function amount(value: number | null): string {
  return value === null ? "—" : formatEtbAmount(value);
}

export async function LastSevenDays({ days, lastSaleDate }: LastSevenDaysProps) {
  const { strings, locale } = await getRequestI18n();
  return (
    <section
      aria-labelledby="last-seven-days-heading"
      className="rounded-card border border-line bg-card p-4 md:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2
            id="last-seven-days-heading"
            className="text-body font-bold text-ink"
          >
            {strings.today.lastSevenDays}
          </h2>
          <p className="mt-1 text-small text-muted">
            {strings.today.lastSale}:{" "}
            <span className="font-semibold text-ink">
              {lastSaleDate ? formatAddisDate(lastSaleDate, locale) : "—"}
            </span>
          </p>
        </div>
        <p className="text-small text-muted">
          {fmt(strings.today.salesCollectedEtb, {
            currency: strings.money.suffix,
          })}
        </p>
      </div>

      <div className="mt-3 hidden grid-cols-7 gap-2 xl:grid">
        {days.map((day) => (
          <div
            key={day.date}
            className="rounded-control bg-page px-2 py-3 text-center"
          >
            <p className="text-small font-semibold text-muted">
              {formatAddisShortDate(day.date, locale)}
            </p>
            <p className="mt-2 text-small font-bold tabular-nums text-ink">
              {amount(day.sales)}
            </p>
            <p className="text-small tabular-nums text-primary">
              {amount(day.collected)}
            </p>
          </div>
        ))}
      </div>

      <div className="mt-3 xl:hidden">
        {days.map((day) => (
          <div
            key={day.date}
            className="flex items-center justify-between gap-3 border-b border-row py-2 last:border-0"
          >
            <p className="text-small font-semibold text-muted">
              {formatAddisDate(day.date, locale)}
            </p>
            <div className="text-right">
              <p className="text-small font-bold tabular-nums text-ink">
                {amount(day.sales)}
              </p>
              <p className="text-small tabular-nums text-primary">
                {amount(day.collected)}
              </p>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-small text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="h-2 w-2 rounded-full bg-ink" />
          {strings.today.sales}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="h-2 w-2 rounded-full bg-primary"
          />
          {strings.today.collected}
        </span>
      </div>
    </section>
  );
}
