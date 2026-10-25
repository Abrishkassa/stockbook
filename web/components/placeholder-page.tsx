import Link from "next/link";
import { strings } from "@/lib/strings";

type PlaceholderPageProps = {
  title: string;
  body: string;
};

export function PlaceholderPage({ title, body }: PlaceholderPageProps) {
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-page-title font-bold text-ink">{title}</h1>
        <p className="mt-2 text-muted">{body}</p>
      </header>

      <Link
        href="/"
        className="inline-flex min-h-touch items-center text-body font-semibold text-accent"
      >
        {strings.placeholders.backHome}
      </Link>
    </div>
  );
}
