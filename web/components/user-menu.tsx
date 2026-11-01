"use client";

import { useEffect, useRef, useState } from "react";
import type { SessionUser } from "@/lib/server/session";
import { useStrings } from "@/lib/i18n/client";
import { LanguageSwitch } from "./language-switch";

type UserMenuProps = {
  user: SessionUser;
  compact?: boolean;
  align?: "start" | "end";
};

/** One chip hosts the account actions and the language switch on every screen. */
export function UserMenu({
  user,
  compact = false,
  align = "end",
}: UserMenuProps) {
  const strings = useStrings();
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function close(event: MouseEvent) {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const initial = user.displayName.trim().charAt(0).toUpperCase() || "S";

  return (
    <div ref={container} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className={`flex min-h-touch items-center gap-2 rounded-control border border-line bg-card px-2 py-1 text-left text-small text-ink ${
          compact ? "" : "w-full"
        }`}
      >
        <span
          aria-hidden="true"
          className="grid min-h-9 min-w-9 place-items-center rounded-control bg-primary-tint px-1 font-bold text-primary"
        >
          {initial}
        </span>
        {compact ? null : (
          <span className="min-w-0">
            <span className="block truncate font-bold">{user.displayName}</span>
            <span className="block truncate text-muted">
              {strings.users.roles[user.role]}
            </span>
          </span>
        )}
        <span aria-hidden="true" className="ml-auto text-muted">
          ▾
        </span>
      </button>

      {open ? (
        <div
          role="menu"
          className={`absolute z-50 mt-2 w-56 max-w-[calc(100vw-2rem)] rounded-card border border-line bg-card p-3 shadow-lg ${
            align === "start" ? "left-0" : "right-0"
          }`}
        >
          <p className="text-small font-bold text-ink">{user.displayName}</p>
          <p className="mt-0.5 text-small text-muted">
            {strings.users.roles[user.role]}
          </p>
          <div className="mt-3 border-t border-row pt-3">
            <LanguageSwitch />
          </div>
          <form action="/api/session/logout" method="post" className="mt-3">
            <button
              type="submit"
              className="min-h-touch w-full rounded-control border border-line px-3 py-2 text-left text-small font-semibold text-danger"
            >
              {strings.logout}
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
}
