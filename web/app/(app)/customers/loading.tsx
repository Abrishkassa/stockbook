import { strings } from "@/lib/strings";

export default function CustomersLoading() {
  return (
    <div className="space-y-5" role="status" aria-live="polite">
      <div className="space-y-2">
        <div className="h-3 w-24 rounded bg-line/60" />
        <div className="h-7 w-36 rounded bg-line/60" />
      </div>
      <div className="h-80 rounded-card border border-line bg-card" />
      <span className="sr-only">{strings.customers.loading}</span>
    </div>
  );
}
