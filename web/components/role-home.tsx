import Link from "next/link";
import { PageHeader } from "@/components/ui/page-header";
import { strings } from "@/lib/strings";

type RoleHomeProps = {
  title: string;
  body: string;
  actionLabel: string;
  actionHref: string;
};

export function RoleHome({
  title,
  body,
  actionLabel,
  actionHref,
}: RoleHomeProps) {
  return (
    <div className="space-y-3">
      <PageHeader title={title} hint={strings.appName} />

      <div className="grid gap-3 xl:grid-cols-[1fr_22rem]">
        <section className="rounded-card border border-line bg-card p-3">
          <p className="max-w-prose text-ink">{body}</p>
        </section>

        <section className="rounded-card border border-line bg-card p-3">
          <p className="text-small font-semibold text-muted">
            {strings.roleHome.nextStep}
          </p>
          <Link
            href={actionHref}
            className="mt-2 flex min-h-save w-full items-center justify-center rounded-control bg-primary px-4 text-small font-bold text-white"
          >
            {actionLabel}
          </Link>
        </section>
      </div>
    </div>
  );
}
