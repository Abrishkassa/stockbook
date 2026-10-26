import { strings } from "@/lib/strings";

export default function CustomersLoading() {
  return (
    <div className="space-y-6" role="status" aria-live="polite">
      <div className="space-y-2">
        <div className="h-7 w-40 rounded bg-line/60" />
        <div className="h-4 w-64 rounded bg-line/40" />
      </div>
      <div className="h-12 w-full max-w-md rounded-control border border-line bg-card" />
      <div className="space-y-3 md:hidden">
        <div className="h-28 rounded-card border border-line bg-card" />
        <div className="h-28 rounded-card border border-line bg-card" />
      </div>
      <div className="hidden h-56 rounded-card border border-line bg-card md:block" />
      <span className="sr-only">{strings.customers.loading}</span>
    </div>
  );
}
