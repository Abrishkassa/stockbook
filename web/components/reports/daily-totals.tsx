import type { DailyMovementTotal } from "@/lib/api/types";
import { fmt } from "@/lib/i18n";
import { getRequestI18n } from "@/lib/i18n/server";

type DailyTotalsProps = {
  totals: DailyMovementTotal[];
};

export async function DailyTotals({ totals }: DailyTotalsProps) {
  const { strings, locale } = await getRequestI18n();
  return (
    <section className="rounded-card border border-line bg-card px-4 py-3.5 print:hidden">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-report-title font-bold text-ink">
          {strings.reports.totalsTitle}
        </h2>
        <p className="text-report-meta text-muted">
          {strings.reports.totalsHint}
        </p>
      </div>

      <div className="mt-2 overflow-x-auto">
        <table className="w-full text-small">
          <thead>
            <tr className="bg-primary text-left text-report-meta font-bold text-white">
              <th scope="col" className="px-2.5 py-2">
                {strings.reports.columns.date}
              </th>
              <th scope="col" className="px-2.5 py-2 text-right">
                {strings.stock.movements.totalsColumns.received}
              </th>
              <th scope="col" className="px-2.5 py-2 text-right">
                {strings.stock.movements.totalsColumns.sold}
              </th>
              <th scope="col" className="px-2.5 py-2 text-right">
                {strings.stock.movements.totalsColumns.adjusted}
              </th>
            </tr>
          </thead>
          <tbody>
            {totals.map((total) => (
              <tr key={total.date} className="border-t border-row">
                <td className="px-2.5 py-1.5 font-semibold text-ink">
                  {total.date}
                </td>
                <td className="px-2.5 py-1.5 text-right tabular-nums text-ink">
                  {total.received}
                </td>
                <td className="px-2.5 py-1.5 text-right tabular-nums text-ink">
                  {total.sold}
                </td>
                <td className="px-2.5 py-1.5 text-right tabular-nums text-ink">
                  {total.adjusted}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
