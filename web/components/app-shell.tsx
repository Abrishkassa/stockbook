import type { ReactNode } from "react";
import type { SessionUser } from "@/lib/server/session";
import { navItemsForRole } from "@/lib/navigation";
import { strings } from "@/lib/strings";
import { AppNav } from "./app-nav";

type AppShellProps = {
  user: SessionUser;
  children: ReactNode;
};

export function AppShell({ user, children }: AppShellProps) {
  const items = navItemsForRole(user.role);

  return (
    <div className="min-h-dvh bg-page text-ink">
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col bg-primary px-4 py-6 text-white md:flex print:hidden">
        <div className="px-2">
          <p className="text-page-title font-bold text-white">{strings.appName}</p>
          <p className="mt-1 text-small font-semibold text-primary-tint">
            {user.displayName}
          </p>
        </div>

        <AppNav items={items} variant="sidebar" />

        <form
          action="/api/session/logout"
          method="post"
          className="mt-auto px-2"
        >
          <button
            type="submit"
            className="min-h-touch w-full rounded-control border border-primary-tint/40 px-3 text-left text-body font-semibold text-white hover:bg-primary-tint/10"
          >
            {strings.logout}
          </button>
        </form>
      </aside>

      <header className="sticky top-0 z-20 rounded-b-header bg-primary px-4 pb-4 pt-4 text-white md:hidden print:hidden">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-small font-semibold text-primary-tint">
              {strings.appName}
            </p>
            <p className="text-body font-bold text-white">{user.displayName}</p>
          </div>
          <span
            aria-hidden="true"
            className="grid h-10 w-10 place-items-center rounded-control bg-primary-tint text-body font-bold text-primary"
          >
            S
          </span>
        </div>
      </header>

      <div className="md:pl-64 print:pl-0">
        <main className="w-full px-page pb-28 pt-6 md:px-8 md:pb-10 md:pt-8 print:px-0 print:py-0 print:pb-0">
          {children}

          <form
            action="/api/session/logout"
            method="post"
            className="mt-10 md:hidden print:hidden"
          >
            <button
              type="submit"
              className="min-h-touch text-small font-semibold text-muted underline"
            >
              {strings.logout}
            </button>
          </form>
        </main>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-card md:hidden print:hidden">
        <AppNav items={items} variant="bottom" />
      </div>
    </div>
  );
}
