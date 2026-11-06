"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import type { SessionUser } from "@/lib/server/session";
import {
  activeGroupId,
  activeHrefFor,
  allHrefs,
  canStartSale,
  nextOpenGroup,
  type NavEntry,
  type NavGroup,
  type NavLink,
} from "@/lib/navigation";
import { strings } from "@/lib/strings";

type SidebarProps = {
  user: SessionUser;
  businessName: string;
  entries: NavEntry[];
};

const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";
const activeFocusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

function initialsFor(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 1).toUpperCase();
  return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
}

function TopLink({
  link,
  active,
}: {
  link: NavLink;
  active: boolean;
}) {
  return (
    <Link
      href={link.href}
      aria-current={active ? "page" : undefined}
      className={`flex h-sidebar-group items-center gap-3 rounded-control px-3 text-sidebar-group transition-colors duration-150 ${
        active ? `${activeFocusRing} bg-card font-bold text-primary` : `${focusRing} font-semibold text-sidebar-child hover:bg-rail-group hover:text-white`
      }`}
    >
      <Icon name={link.icon} />
      {link.label}
    </Link>
  );
}

function ChildLink({
  link,
  active,
}: {
  link: NavLink;
  active: boolean;
}) {
  return (
    <Link
      href={link.href}
      aria-current={active ? "page" : undefined}
      className={`flex h-sidebar-child items-center rounded-sm px-3 text-sidebar-link transition-colors duration-150 ${
        active ? `${activeFocusRing} bg-card font-bold text-primary` : `${focusRing} font-medium text-sidebar-child hover:bg-rail-group hover:text-white`
      }`}
    >
      {link.label}
    </Link>
  );
}

function GroupBlock({
  group,
  activeHref,
  open,
  onToggle,
}: {
  group: NavGroup;
  activeHref: string | null;
  open: boolean;
  onToggle: () => void;
}) {
  const groupActive = [...group.children, ...(group.reports ?? [])].some(
    (child) => child.href === activeHref,
  );

  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={`nav-group-${group.id}`}
        onClick={onToggle}
        className={`flex h-sidebar-group w-full items-center gap-3 rounded-control px-3 text-sidebar-group transition-colors duration-150 ${
          groupActive
            ? `${activeFocusRing} bg-card font-bold text-primary`
            : `${focusRing} font-semibold text-white hover:bg-rail-group`
        }`}
      >
        <Icon name={group.icon} />
        <span className="flex-1 text-left">{group.label}</span>
        <Icon
          name="chevron"
          size={16}
          className={`transition-transform duration-150 ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open ? (
        <div
          id={`nav-group-${group.id}`}
          className="ml-sidebar-indent mt-1 flex flex-col border-l-2 border-sidebar-line py-1"
        >
          {group.children.map((child) => (
            <ChildLink
              key={child.href}
              link={child}
              active={child.href === activeHref}
            />
          ))}

          {(group.reports ?? []).length > 0 ? (
            <>
              <p className="px-3 pb-1 pt-2 text-sidebar-label font-bold uppercase tracking-[0.12em] text-sidebar-child">
                {strings.nav.reports}
              </p>
              {(group.reports ?? []).map((child) => (
                <ChildLink
                  key={child.href}
                  link={child}
                  active={child.href === activeHref}
                />
              ))}
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function Sidebar({ user, businessName, entries }: SidebarProps) {
  const pathname = usePathname();
  const activeHref = activeHrefFor(pathname, allHrefs(entries));
  const autoGroup = activeGroupId(entries, pathname);

  // The open group is remembered per route. Deriving the default during render means a
  // navigation opens the group that owns the page without an extra effect.
  const [state, setState] = useState<{ path: string; openId: string | null }>({
    path: pathname,
    openId: autoGroup,
  });
  const openId = state.path === pathname ? state.openId : autoGroup;

  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!menuOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  function toggleGroup(groupId: string) {
    setState({ path: pathname, openId: nextOpenGroup(openId, groupId) });
  }

  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-sidebar flex-col bg-primary px-3 py-3.5 print:hidden xl:flex">
      <div className="flex shrink-0 flex-col gap-1">
        <p className="text-sidebar-brand font-bold text-white">
          {strings.appName}
        </p>
        <p className="truncate text-sidebar-small text-primary-tint">
          {businessName}
        </p>
      </div>

      {canStartSale(user.role) ? (
        <Link
          href="/sale"
          className={`mt-1 flex h-sidebar-cta w-full items-center justify-center gap-1.5 rounded-control bg-card text-sidebar-group font-bold text-primary transition-colors duration-150 hover:bg-primary-tint ${focusRing}`}
        >
          <Icon name="plus" size={18} />
          {strings.nav.newSale}
        </Link>
      ) : null}

      <nav
        aria-label={strings.nav.menuLabel}
        className="no-scrollbar mt-1 flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto py-1"
      >
        {entries.map((entry) =>
          entry.kind === "link" ? (
            <TopLink
              key={entry.link.href}
              link={entry.link}
              active={entry.link.href === activeHref}
            />
          ) : (
            <GroupBlock
              key={entry.group.id}
              group={entry.group}
              activeHref={activeHref}
              open={openId === entry.group.id}
              onToggle={() => toggleGroup(entry.group.id)}
            />
          ),
        )}
      </nav>

      <div className="relative mt-1 shrink-0">
        {menuOpen ? (
          <>
            <button
              type="button"
              tabIndex={-1}
              aria-hidden="true"
              onClick={() => setMenuOpen(false)}
              className="fixed inset-0 z-30 cursor-default"
            />
            <div
              role="menu"
              aria-label={strings.nav.accountMenu}
              className="absolute bottom-full left-0 right-0 z-40 mb-1 rounded-control border border-line bg-card p-1"
            >
              <form action="/api/session/logout" method="post">
                <button
                  type="submit"
                  role="menuitem"
                  className="flex min-h-touch w-full items-center gap-2 rounded-control px-2 text-small font-semibold text-ink hover:bg-page"
                >
                  <Icon name="logout" size={18} />
                  {strings.nav.logOut}
                </button>
              </form>
            </div>
          </>
        ) : null}

        <button
          type="button"
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          aria-label={strings.nav.accountMenu}
          onClick={() => setMenuOpen((open) => !open)}
          className={`flex h-sidebar-cta w-full items-center gap-2 rounded-control px-1 text-left transition-colors duration-150 hover:bg-rail-group ${focusRing}`}
        >
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary-tint text-sidebar-label font-bold text-primary">
            {initialsFor(user.displayName)}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sidebar-child font-semibold text-white">
              {user.displayName}
            </span>
            <span className="block truncate text-sidebar-label text-primary-tint">
              {user.role}
            </span>
          </span>
          <Icon
            name="chevron"
            size={14}
            className={`shrink-0 text-white transition-transform duration-150 ${
              menuOpen ? "rotate-180" : ""
            }`}
          />
        </button>
      </div>
    </aside>
  );
}
