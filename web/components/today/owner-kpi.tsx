import { formatEtbAmount } from "@/lib/money";
import { strings } from "@/lib/strings";
import {
  ownerOverdueText,
  type OwnerDebt,
  type OwnerKpiTile,
  type OwnerTrend,
} from "./owner-home-data";

const trendClasses: Record<OwnerTrend, string> = {
  up: "text-primary",
  down: "text-danger",
  flat: "text-muted",
  none: "text-muted",
};

type OwnerKpiRowProps = {
  tiles: readonly OwnerKpiTile[];
  debt: OwnerDebt;
};

function Amount({ value }: { value: number }) {
  return (
    <>
      {formatEtbAmount(value)}{" "}
      <span className="text-small font-semibold text-muted">
        {strings.currency}
      </span>
    </>
  );
}

function KpiTile({ tile }: { tile: OwnerKpiTile }) {
  return (
    <li className="min-w-0 rounded-card border border-line bg-card p-3">
      <p className="truncate text-small font-semibold text-muted">
        {tile.label}
      </p>
      <p className="mt-0.5 truncate text-stat font-bold tabular-nums text-primary">
        {tile.failed || tile.value === null ? "—" : <Amount value={tile.value} />}
      </p>
      <p
        className={`truncate text-small font-semibold ${trendClasses[tile.trend]}`}
        title={tile.changeText}
      >
        {tile.changeText}
      </p>
    </li>
  );
}

function OwedTile({ debt }: { debt: OwnerDebt }) {
  const overdueText = ownerOverdueText(debt);
  const isLate = debt.overdue !== null && debt.overdue > 0;

  return (
    <li className="min-w-0 rounded-card border border-line border-l-[8px] border-l-danger bg-danger-tint p-3">
      <p className="truncate text-small font-semibold text-muted">
        {strings.home.owed}
      </p>
      <p className="mt-0.5 truncate text-stat font-bold tabular-nums text-ink">
        {debt.failed || debt.owed === null ? "—" : <Amount value={debt.owed} />}
      </p>
      <p
        className={`truncate text-small font-semibold ${
          debt.failed || isLate ? "text-danger" : "text-muted"
        }`}
        title={overdueText}
      >
        {overdueText}
      </p>
    </li>
  );
}

/** Four tiles in one desktop row and a 2x2 grid on phones. */
export function OwnerKpiRow({ tiles, debt }: OwnerKpiRowProps) {
  return (
    <ul className="grid grid-cols-2 gap-2 xl:grid-cols-4">
      {tiles.map((tile) => (
        <KpiTile key={tile.key} tile={tile} />
      ))}
      <OwedTile debt={debt} />
    </ul>
  );
}
