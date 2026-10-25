import Link from "next/link";
import { ALL_ROLES } from "@/lib/roles";
import { requireSession } from "@/lib/server/session";
import { strings } from "@/lib/strings";

// One job: explain a role mismatch without leaking another role's screen.
// API calls: /api/auth/me via requireSession only.
export default async function ForbiddenPage() {
  await requireSession(ALL_ROLES);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-page-title font-bold text-ink">
          {strings.forbidden.title}
        </h1>
        <p className="mt-2 text-muted">{strings.forbidden.body}</p>
      </header>

      <Link
        href="/"
        className="inline-flex min-h-touch items-center text-body font-semibold text-accent"
      >
        {strings.forbidden.backHome}
      </Link>
    </div>
  );
}
