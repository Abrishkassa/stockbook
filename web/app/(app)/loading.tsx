import { strings } from "@/lib/strings";

export default function AppLoading() {
  return (
    <div className="flex flex-col gap-3" role="status" aria-live="polite">
      <div className="flex min-h-page-header flex-wrap items-center justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <div className="h-6 w-20 rounded bg-line/60" />
          <div className="h-3 w-40 rounded bg-line/60" />
        </div>
        <div className="h-segment w-56 rounded-control bg-line/60" />
      </div>

      <div className="h-8 rounded-card border border-line bg-card" />

      <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((tile) => (
          <div
            key={tile}
            className="h-[5.5rem] rounded-card border border-line bg-card"
          />
        ))}
      </div>

      <div className="grid gap-3 xl:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)]">
        <div className="h-[15rem] rounded-card border border-line bg-card" />
        <div className="h-[15rem] rounded-card border border-line bg-card" />
      </div>

      <div className="grid gap-3 xl:grid-cols-2">
        <div className="h-56 rounded-card border border-line bg-card" />
        <div className="h-56 rounded-card border border-line bg-card" />
      </div>

      <div className="h-56 rounded-card border border-line bg-card" />

      <span className="sr-only">{strings.home.loading}</span>
    </div>
  );
}
