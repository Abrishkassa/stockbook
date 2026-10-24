import { formatEtbAmount } from "@/lib/money";
import { strings } from "@/lib/strings";

type StatCardProps = {
  label: string;
  value: number;
};

export function StatCard({ label, value }: StatCardProps) {
  return (
    <div className="rounded-md border border-line bg-card p-4">
      <p className="text-small font-semibold text-muted">{label}</p>
      <p className="mt-1 text-stat font-extrabold tabular-nums text-ink">
        {formatEtbAmount(value)}
      </p>
      <p className="text-small text-muted">{strings.currency}</p>
    </div>
  );
}
