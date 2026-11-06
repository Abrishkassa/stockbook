import Link from "next/link";
import type { ReactNode } from "react";
import { PageHeader } from "@/components/ui/page-header";
import type { Role } from "@/lib/api/types";
import { reportTabsForRole } from "@/lib/reports";
import { strings } from "@/lib/strings";

type ReportShellProps = {
  active: string;
  title: string;
  role: Role;
  children: ReactNode;
};

/**
 * Shared report chrome: compact page title, breadcrumb hint and the report tabs.
 * The Movements tab is omitted for roles the backend does not allow there.
 */
export function ReportShell({
  active,
  title,
  role,
  children,
}: ReportShellProps) {
  const tabs = reportTabsForRole(role);

  return (
    <div className="space-y-3">
      <PageHeader
        title={title}
        className="print:hidden"
        hint={
          <Link
            href="/stock"
            className="font-semibold text-primary underline-offset-2 hover:underline"
          >
            {strings.reports.breadcrumb}
          </Link>
        }
      />

      <nav
        aria-label={strings.reports.breadcrumb}
        className="flex flex-nowrap gap-2 overflow-x-auto print:hidden"
      >
        {tabs.map((tab) => {
          const current = tab.href === active;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={current ? "page" : undefined}
              className={`inline-flex shrink-0 whitespace-nowrap rounded-tab px-3 text-small ${
                current
                  ? "bg-primary font-bold text-white"
                  : "border border-line bg-card font-semibold text-ink hover:bg-page"
              } min-h-touch items-center xl:min-h-report-tab`}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>

      {children}
    </div>
  );
}
