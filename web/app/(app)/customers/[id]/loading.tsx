import { strings } from "@/lib/strings";

export default function CustomerLedgerLoading() {
  return (
    <div className="space-y-5" role="status" aria-live="polite">
      <div className="space-y-2">
        <div className="h-3 w-24 rounded bg-line/60" />
        <div className="h-8 w-48 rounded bg-line/60" />
      </div>
      <div className="h-40 rounded-card border border-line bg-card" />
      <div className="h-80 rounded-card border border-line bg-card" />
      <span className="sr-only">{strings.ledger.loading}</span>
    </div>
  );
}
