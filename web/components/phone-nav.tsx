"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import {
  activeHrefFor,
  type NavGroup,
  type PhoneNav,
} from "@/lib/navigation";
import { strings } from "@/lib/strings";

type PhoneNavBarProps = {
  nav: PhoneNav;
};

function moreHrefsFor(nav: PhoneNav): string[] {
  return [
    ...nav.primary.map((link) => link.href),
    ...nav.links.map((link) => link.href),
    ...nav.groups.flatMap((group) => [
      ...group.children.map((child) => child.href),
      ...(group.reports ?? []).map((child) => child.href),
    ]),
  ];
}

function MoreLink({ href, label, icon }: { href: string; label: string; icon: NavGroup["icon"] }) {
  return (
    <li>
      <Link
        href={href}
        className="flex min-h-touch items-center gap-3 rounded-control px-2 text-body font-semibold text-ink hover:bg-page"
      >
        <Icon name={icon} size={20} />
        {label}
      </Link>
    </li>
  );
}

function MoreSection({ group }: { group: NavGroup }) {
  return (
    <div>
      <p className="px-2 text-small font-bold text-muted">{group.label}</p>
      <ul className="mt-1 space-y-0.5">
        {group.children.map((child) => (
          <MoreLink
            key={child.href}
            href={child.href}
            label={child.label}
            icon={child.icon}
          />
        ))}
      </ul>

      {(group.reports ?? []).length > 0 ? (
        <>
          <p className="px-2 pb-1 pt-2 text-sidebar-label font-bold uppercase tracking-[0.12em] text-muted">
            {strings.nav.reports}
          </p>
          <ul className="space-y-0.5">
            {(group.reports ?? []).map((child) => (
              <MoreLink
                key={child.href}
                href={child.href}
                label={child.label}
                icon={child.icon}
              />
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}

export function PhoneNavBar({ nav }: PhoneNavBarProps) {
  const pathname = usePathname();
  const current = activeHrefFor(pathname, moreHrefsFor(nav));
  // A route change closes the sheet without an effect: the open path no longer matches.
  const [menuPath, setMenuPath] = useState<string | null>(null);
  const moreOpen = menuPath === pathname;

  useEffect(() => {
    if (!moreOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuPath(null);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [moreOpen]);

  const primaryHrefs = nav.primary.map((link) => link.href);
  const moreIsActive =
    current !== null && !primaryHrefs.includes(current);

  const columns = nav.primary.length + 1;

  return (
    <>
      {moreOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={strings.nav.moreTitle}
          className="fixed inset-x-0 bottom-touch z-40 max-h-[70dvh] overflow-y-auto rounded-t-card border-t border-line bg-card p-4 pb-6 xl:hidden"
        >
          <div className="flex items-center justify-between gap-3">
            <p className="text-body font-bold text-ink">
              {strings.nav.moreTitle}
            </p>
            <button
              type="button"
              onClick={() => setMenuPath(null)}
              className="flex min-h-touch items-center gap-2 rounded-control border border-line px-3 text-small font-semibold text-muted"
            >
              <Icon name="close" size={18} />
              {strings.nav.closeMore}
            </button>
          </div>

          <div className="mt-3 space-y-4">
            {nav.links.length > 0 ? (
              <div>
                <p className="px-2 text-small font-bold text-muted">
                  {strings.nav.otherScreens}
                </p>
                <ul className="mt-1 space-y-0.5">
                  {nav.links.map((link) => (
                    <MoreLink
                      key={link.href}
                      href={link.href}
                      label={link.label}
                      icon={link.icon}
                    />
                  ))}
                </ul>
              </div>
            ) : null}

            {nav.groups.map((group) => (
              <MoreSection key={group.id} group={group} />
            ))}
          </div>

          <form
            action="/api/session/logout"
            method="post"
            className="mt-4 border-t border-line pt-3"
          >
            <button
              type="submit"
              className="flex min-h-touch items-center gap-2 rounded-control px-2 text-small font-semibold text-muted hover:bg-page"
            >
              <Icon name="logout" size={18} />
              {strings.nav.logOut}
            </button>
          </form>
        </div>
      ) : null}

      <nav
        aria-label={strings.nav.menuLabel}
        className="grid border-t border-line bg-card"
        style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
      >
        {nav.primary.map((link) => {
          const active = link.href === current;
          return (
            <Link
              key={link.href}
              href={link.href}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-touch items-center justify-center px-1 text-small ${
                active ? "font-bold text-primary" : "font-semibold text-muted"
              }`}
            >
              {link.label}
            </Link>
          );
        })}

        <button
          type="button"
          aria-expanded={moreOpen}
          aria-haspopup="dialog"
          onClick={() => setMenuPath(moreOpen ? null : pathname)}
          className={`flex min-h-touch items-center justify-center gap-1 px-1 text-small ${
            moreIsActive
              ? "font-bold text-primary"
              : "font-semibold text-muted"
          }`}
        >
          {strings.nav.more}
        </button>
      </nav>
    </>
  );
}
