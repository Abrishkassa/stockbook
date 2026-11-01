import Link from "next/link";
import { fmt } from "@/lib/i18n";
import { getRequestI18n } from "@/lib/i18n/server";

type PlaceholderPageProps = {
  title: string;
  body: string;
};

export async function PlaceholderPage({ title, body }: PlaceholderPageProps) {
  const { strings, locale } = await getRequestI18n();
  return (
    <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr] lg:items-center">
      <header>
        <p className="text-small font-semibold text-primary">{strings.appName}</p>
        <h1 className="mt-1 text-page-title font-bold text-ink">{title}</h1>
        <p className="mt-2 max-w-prose text-muted">{body}</p>
      </header>

      <div className="rounded-card border border-line bg-card p-5 md:p-6">
        <p className="text-small font-semibold text-muted">
          {strings.placeholders.comingNext}
        </p>
        <p className="mt-1 text-body font-semibold text-ink">{title}</p>
        <Link
          href="/"
          className="mt-4 inline-flex min-h-touch items-center rounded-control bg-primary px-4 text-body font-bold text-white"
        >
          {strings.placeholders.backHome}
        </Link>
      </div>
    </div>
  );
}
