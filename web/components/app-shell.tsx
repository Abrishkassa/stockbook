import type { ReactNode } from "react";
import type { SessionUser } from "@/lib/server/session";
import { navEntriesForRole, phoneNavForRole } from "@/lib/navigation";
import { strings } from "@/lib/strings";
import { PhoneNavBar } from "./phone-nav";
import { Sidebar } from "./sidebar";

type AppShellProps = {
  user: SessionUser;
  businessName: string;
  children: ReactNode;
};

export function AppShell({ user, businessName, children }: AppShellProps) {
  const entries = navEntriesForRole(user.role);
  const phone = phoneNavForRole(user.role);

  return (
    <div className="min-h-dvh bg-page text-ink">
      <Sidebar user={user} businessName={businessName} entries={entries} />

      <header className="sticky top-0 z-20 rounded-b-header bg-primary px-4 pb-4 pt-4 text-white print:hidden xl:hidden">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-small font-semibold text-primary-tint">
              {strings.appName}
            </p>
            <p className="text-body font-bold text-white">{user.displayName}</p>
          </div>
          <span
            aria-hidden="true"
            className="grid size-10 place-items-center rounded-control bg-primary-tint text-body font-bold text-primary"
          >
            S
          </span>
        </div>
      </header>

      <div className="print:pl-0 xl:pl-sidebar">
        <main className="w-full px-page pb-28 pt-4 xl:px-page xl:pb-4 xl:pt-4 print:px-0 print:py-0 print:pb-0">
          {children}
        </main>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 xl:hidden print:hidden">
        <PhoneNavBar nav={phone} />
      </div>
    </div>
  );
}
