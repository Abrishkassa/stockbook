import Link from "next/link";
import { StatusPill } from "@/components/status-pill";
import { ALL_ROLES } from "@/lib/roles";
import { requireSession } from "@/lib/server/session";
import { fmt } from "@/lib/i18n";
import { getRequestI18n } from "@/lib/i18n/server";

// One job: explain a role mismatch without leaking another role's screen.
// API calls: /api/auth/me via requireSession only.
export default async function ForbiddenPage() {
  const { strings, locale } = await getRequestI18n();
  await requireSession(ALL_ROLES);

  return (
    <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr] lg:items-center">
      <header>
        <StatusPill tone="danger">{strings.forbidden.noAccess}</StatusPill>
        <h1 className="mt-3 text-page-title font-bold text-ink">
          {strings.forbidden.title}
        </h1>
        <p className="mt-2 max-w-prose text-muted">{strings.forbidden.body}</p>
      </header>

      <div className="rounded-card border border-line bg-danger-tint p-5 md:p-6">
        <p className="text-small font-semibold text-danger">
          {strings.forbidden.helpLabel}
        </p>
        <Link
          href="/"
          className="mt-4 inline-flex min-h-touch items-center rounded-control bg-primary px-4 text-body font-bold text-white"
        >
          {strings.forbidden.backHome}
        </Link>
      </div>
    </div>
  );
}
