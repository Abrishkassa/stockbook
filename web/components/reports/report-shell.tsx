import Link from "next/link";
import type { ReactNode } from "react";
import type { Role } from "@/lib/api/types";
import { reportTabsForRole } from "@/lib/reports";
import { fmt } from "@/lib/i18n";
import { getRequestI18n } from "@/lib/i18n/server";

type ReportShellProps = {
  active: string;
  title: string;
  role: Role;
  children: ReactNode;
};

/**
 * Shared report chrome: breadcrumb, page title and the three report tabs. The Movements
 * tab is omitted for roles the backend does not allow on that endpoint.
 */
export async function ReportShell({
  active,
  title,
  role,
  children,
}: ReportShellProps) {
  const { strings, locale } = await getRequestI18n();
  const tabs = reportTabsForRole(role);

  return (
    <div className="space-y-5">
      <header>
        <p className="text-report-meta text-muted">
          <Link href="/stock" className="font-semibold hover:underline">
            {strings.reports.breadcrumb}
          </Link>
          <span aria-hidden="true"> › </span>
          <span className="font-semibold text-ink">{title}</span>
        </p>
        <h1 className="mt-1 text-report-page font-bold text-ink">{title}</h1>

        <nav
          aria-label={strings.reports.breadcrumb}
          className="mt-3 flex flex-wrap gap-2"
        >
          {tabs.map((tab) => {
            const current = tab.href === active;
            return (
              <Link
                key={tab.href}
                href={tab.href}
                aria-current={current ? "page" : undefined}
                className={`inline-flex h-report-tab items-center rounded-tab px-4 text-small ${
                  current
                    ? "bg-primary font-bold text-white"
                    : "border border-line bg-card font-semibold text-ink hover:bg-page"
                }`}
              >
                {tab.label}
              </Link>
            );
          })}
        </nav>
      </header>

      {children}
    </div>
  );
}
