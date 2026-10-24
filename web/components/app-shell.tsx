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
    <div className="min-h-dvh bg-ground text-ink">
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col border-r border-line bg-ground px-4 py-6 md:flex">
        <div className="px-2">
          <p className="text-page-title font-bold text-ink">{strings.appName}</p>
          <p className="mt-1 text-small text-muted">{user.displayName}</p>
        </div>

        <AppNav items={items} variant="sidebar" />

        <form
          action="/api/session/logout"
          method="post"
          className="mt-auto px-2"
        >
          <button
            type="submit"
            className="min-h-touch w-full rounded-md border border-line px-3 text-left text-body font-semibold text-ink"
          >
            {strings.logout}
          </button>
        </form>
      </aside>

      <div className="md:pl-64">
        <main className="mx-auto w-full max-w-[720px] px-page pb-28 pt-6 md:pb-10 md:pt-10">
          {children}

          <form
            action="/api/session/logout"
            method="post"
            className="mt-10 md:hidden"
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

      <div className="fixed inset-x-0 bottom-0 border-t border-line bg-ground md:hidden">
        <AppNav items={items} variant="bottom" />
      </div>
    </div>
  );
}
