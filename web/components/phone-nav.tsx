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
import { useStrings } from "@/lib/i18n/client";

type PhoneNavBarProps = {
  nav: PhoneNav;
};

function activeHref(nav: PhoneNav, pathname: string): string | null {
  const hrefs = [
    ...nav.primary.map((link) => link.href),
    ...nav.links.map((link) => link.href),
    ...nav.groups.flatMap((group) => group.children.map((child) => child.href)),
  ];
  return activeHrefFor(pathname, hrefs);
}

function MoreSection({ group }: { group: NavGroup }) {
  return (
    <div>
      <p className="px-2 text-small font-bold text-muted">{group.label}</p>
      <ul className="mt-1 space-y-0.5">
        {group.children.map((child) => (
          <li key={child.href}>
            <Link
              href={child.href}
              className="flex min-h-touch items-center gap-3 rounded-control px-2 text-body font-semibold text-ink hover:bg-page"
            >
              <Icon name={child.icon} size={20} />
              {child.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function PhoneNavBar({ nav }: PhoneNavBarProps) {
  const strings = useStrings();
  const pathname = usePathname();
  const current = activeHref(nav, pathname);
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

  const moreHrefs = [
    ...nav.links.map((link) => link.href),
    ...nav.groups.flatMap((group) => group.children.map((child) => child.href)),
  ];
  const moreIsActive = current !== null && moreHrefs.includes(current);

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
                    <li key={link.href}>
                      <Link
                        href={link.href}
                        className="flex min-h-touch items-center gap-3 rounded-control px-2 text-body font-semibold text-ink hover:bg-page"
                      >
                        <Icon name={link.icon} size={20} />
                        {link.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {nav.groups.map((group) => (
              <MoreSection key={group.id} group={group} />
            ))}
          </div>
        </div>
      ) : null}

      <nav
        aria-label={strings.nav.railLabel}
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
