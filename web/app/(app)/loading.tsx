import { strings } from "@/lib/strings";

export default function AppLoading() {
  return (
    <div className="space-y-5" role="status" aria-live="polite">
      <div className="space-y-2">
        <div className="h-3 w-40 rounded bg-line/60" />
        <div className="h-7 w-24 rounded bg-line/60" />
      </div>

      <div className="grid grid-cols-2 gap-3 xl:flex">
        <div className="col-span-2 h-32 rounded-card border border-line bg-card xl:flex-[1.7]" />
        <div className="h-24 rounded-card border border-line bg-card xl:flex-1" />
        <div className="h-24 rounded-card border border-line bg-card xl:flex-1" />
      </div>

      <div className="h-40 rounded-card border border-line bg-card" />

      <div className="grid gap-4 xl:grid-cols-2">
        <div className="h-56 rounded-card border border-line bg-card" />
        <div className="h-56 rounded-card border border-line bg-card" />
      </div>

      <div className="h-56 rounded-card border border-line bg-card" />

      <span className="sr-only">{strings.today.loading}</span>
    </div>
  );
}
