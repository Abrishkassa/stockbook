import { strings } from "@/lib/strings";

export default function PaymentsLoading() {
  return (
    <div className="space-y-5" role="status" aria-live="polite">
      <div className="space-y-2">
        <div className="h-3 w-20 rounded bg-line/60" />
        <div className="h-7 w-32 rounded bg-line/60" />
      </div>
      <div className="h-52 rounded-card border border-line bg-card" />
      <div className="h-72 rounded-card border border-line bg-card" />
      <span className="sr-only">{strings.payments.loading}</span>
    </div>
  );
}
