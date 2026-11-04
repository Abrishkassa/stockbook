import type { DailyMovementTotal } from "@/lib/api/types";
import { strings } from "@/lib/strings";

type DailyTotalsProps = {
  totals: DailyMovementTotal[];
};

export function DailyTotals({ totals }: DailyTotalsProps) {
  return (
    <section className="rounded-card border border-line bg-card p-3 print:hidden">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-card-title font-bold text-ink">
          {strings.reports.totalsTitle}
        </h2>
        <p className="text-small text-muted">{strings.reports.totalsHint}</p>
      </div>

      <div className="mt-2 overflow-x-auto rounded-control border border-row">
        <table className="w-full text-table">
          <thead className="bg-primary">
            <tr className="h-table-head text-left text-small font-bold text-white">
              <th scope="col" className="px-2.5">
                {strings.reports.columns.date}
              </th>
              <th scope="col" className="px-2.5 text-right">
                {strings.stock.movements.totalsColumns.received}
              </th>
              <th scope="col" className="px-2.5 text-right">
                {strings.stock.movements.totalsColumns.sold}
              </th>
              <th scope="col" className="px-2.5 text-right">
                {strings.stock.movements.totalsColumns.adjusted}
              </th>
            </tr>
          </thead>
          <tbody>
            {totals.map((total) => (
              <tr key={total.date} className="h-table-row border-t border-row">
                <td className="px-2.5 font-semibold text-ink">
                  {total.date}
                </td>
                <td className="px-2.5 text-right tabular-nums text-ink">
                  {total.received}
                </td>
                <td className="px-2.5 text-right tabular-nums text-ink">
                  {total.sold}
                </td>
                <td className="px-2.5 text-right tabular-nums text-ink">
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
