import { fmt } from "@/lib/i18n";
import { getRequestI18n } from "@/lib/i18n/server";

export default async function SaleLoading() {
  const { strings, locale } = await getRequestI18n();
  return (
    <div className="space-y-5" role="status" aria-live="polite">
      <div className="space-y-2">
        <div className="h-3 w-24 rounded bg-line/60" />
        <div className="h-7 w-32 rounded bg-line/60" />
      </div>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="space-y-4">
          <div className="h-36 rounded-card border border-line bg-card" />
          <div className="h-72 rounded-card border border-line bg-card" />
        </div>
        <div className="h-72 rounded-card border border-line bg-card" />
      </div>
      <span className="sr-only">{strings.sale.loading}</span>
    </div>
  );
}
