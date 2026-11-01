import { fmt } from "@/lib/i18n";
import { getRequestI18n } from "@/lib/i18n/server";

export default async function CustomersLoading() {
  const { strings, locale } = await getRequestI18n();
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
