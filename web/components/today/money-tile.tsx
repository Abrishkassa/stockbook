import { formatEtbAmount } from "@/lib/money";
import { fmt } from "@/lib/i18n";
import { getRequestI18n } from "@/lib/i18n/server";

type MoneyTileTone = "default" | "danger" | "dangerTint";

const toneClasses: Record<MoneyTileTone, string> = {
  default: "border-line bg-card",
  danger: "border-danger bg-danger",
  dangerTint: "border-line bg-danger-tint",
};

type MoneyTileProps = {
  label: string;
  value: number | null;
  tone?: MoneyTileTone;
  emphasis?: "stat" | "hero";
};

export async function MoneyTile({
  label,
  value,
  tone = "default",
  emphasis = "stat",
}: MoneyTileProps) {
  const { strings } = await getRequestI18n();
  const isDanger = tone === "danger";
  const hasRedEdge = tone === "dangerTint";

  return (
    <div
      className={`relative h-full overflow-hidden rounded-card border p-4 md:p-5 ${toneClasses[tone]}`}
    >
      {hasRedEdge ? (
        <span
          aria-hidden="true"
          className="absolute inset-y-0 left-0 w-[10px] bg-danger"
        />
      ) : null}
      <div className={hasRedEdge ? "pl-3" : undefined}>
        <p
          className={`text-small font-semibold ${
            isDanger ? "text-white/90" : "text-muted"
          }`}
        >
          {label}
        </p>
        <p
          className={`mt-1 font-bold tabular-nums ${
            emphasis === "hero" ? "text-hero md:text-hero-lg" : "text-stat"
          } ${
            isDanger
              ? "text-white"
              : tone === "dangerTint"
                ? "text-ink"
                : "text-primary"
          }`}
        >
          {value === null ? "—" : formatEtbAmount(value)}
        </p>
        <p className={`text-small ${isDanger ? "text-white/80" : "text-muted"}`}>
          {strings.money.suffix}
        </p>
      </div>
    </div>
  );
}
