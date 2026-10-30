"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import type { SessionUser } from "@/lib/server/session";
import { navEntriesForRole, phoneNavForRole } from "@/lib/navigation";
import { strings } from "@/lib/strings";
import { NavRail } from "./nav-rail";
import { PhoneNavBar } from "./phone-nav";

type AppShellProps = {
  user: SessionUser;
  children: ReactNode;
};

const PIN_KEY = "stockbook.rail-pinned";
const PIN_EVENT = "stockbook:rail-pinned";

function subscribeToPin(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  window.addEventListener(PIN_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(PIN_EVENT, onChange);
  };
}

function readPin(): boolean {
  try {
    return window.localStorage.getItem(PIN_KEY) === "1";
  } catch {
    return false;
  }
}

/** The server cannot read localStorage, so the first paint is always the narrow rail. */
function serverPin(): boolean {
  return false;
}

export function AppShell({ user, children }: AppShellProps) {
  const entries = navEntriesForRole(user.role);
  const phone = phoneNavForRole(user.role);

  const pinned = useSyncExternalStore(
    subscribeToPin,
    readPin,
    serverPin,
  );

  function togglePinned() {
    try {
      window.localStorage.setItem(PIN_KEY, pinned ? "0" : "1");
    } catch {
      // The preference simply will not survive a reload.
    }
    window.dispatchEvent(new Event(PIN_EVENT));
  }

  return (
    <div className="min-h-dvh bg-page text-ink">
      <aside
        className={`fixed inset-y-0 left-0 z-30 hidden flex-col bg-primary py-2.5 print:hidden xl:flex ${
          pinned ? "w-56" : "w-rail"
        } transition-[width] duration-150`}
      >
        <NavRail entries={entries} pinned={pinned} onTogglePin={togglePinned} />
      </aside>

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

      <div
        className={`print:pl-0 ${pinned ? "xl:pl-56" : "xl:pl-rail"} transition-[padding] duration-150`}
      >
        <main className="w-full px-page pb-28 pt-6 xl:px-8 xl:pb-10 xl:pt-8 print:px-0 print:py-0 print:pb-0">
          {children}

          <form
            action="/api/session/logout"
            method="post"
            className="mt-10 xl:hidden print:hidden"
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

      <div className="fixed inset-x-0 bottom-0 z-30 xl:hidden print:hidden">
        <PhoneNavBar nav={phone} />
      </div>
    </div>
  );
}
