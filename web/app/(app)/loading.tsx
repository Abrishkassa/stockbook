import { strings } from "@/lib/strings";

export default function AppLoading() {
  return (
    <div className="space-y-6" role="status" aria-live="polite">
      <div className="space-y-2">
        <div className="h-3 w-40 rounded bg-card" />
        <div className="h-7 w-24 rounded bg-card" />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="h-28 rounded-md border border-line bg-card" />
        <div className="h-28 rounded-md border border-line bg-card" />
      </div>

      <div className="h-28 rounded-md border border-line bg-card" />

      <span className="sr-only">{strings.today.loading}</span>
    </div>
  );
}
