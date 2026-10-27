import { strings } from "@/lib/strings";

export default function InvoiceLoading() {
  return (
    <div className="space-y-5" role="status" aria-live="polite">
      <div className="space-y-2">
        <div className="h-3 w-20 rounded bg-line/60" />
        <div className="h-7 w-44 rounded bg-line/60" />
      </div>
      <div className="h-[32rem] rounded-card border border-line bg-card" />
      <span className="sr-only">{strings.invoice.loading}</span>
    </div>
  );
}
