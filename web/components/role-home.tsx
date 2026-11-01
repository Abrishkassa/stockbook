import Link from "next/link";
import { fmt } from "@/lib/i18n";
import { getRequestI18n } from "@/lib/i18n/server";

type RoleHomeProps = {
  title: string;
  body: string;
  actionLabel: string;
  actionHref: string;
};

export async function RoleHome({
  title,
  body,
  actionLabel,
  actionHref,
}: RoleHomeProps) {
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
          {strings.roleHome.nextStep}
        </p>
        <Link
          href={actionHref}
          className="mt-3 flex min-h-touch w-full items-center justify-center rounded-control bg-primary px-4 text-body font-bold text-white"
        >
          {actionLabel}
        </Link>
      </div>
    </div>
  );
}
