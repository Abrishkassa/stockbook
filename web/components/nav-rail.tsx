"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import {
  activeHrefFor,
  allHrefs,
  type NavEntry,
  type NavGroup,
  type NavLink,
} from "@/lib/navigation";
import { strings } from "@/lib/strings";

type NavRailProps = {
  entries: NavEntry[];
  pinned: boolean;
  onTogglePin: () => void;
};

type TooltipState = { key: string; label: string } | null;

function railButtonClass(pinned: boolean, active: boolean): string {
  const base = pinned
    ? "flex h-rail-button w-full items-center gap-2 rounded-rail px-2 text-left"
    : "flex size-rail-button items-center justify-center rounded-rail";

  return `${base} transition-colors duration-150 ${
    active
      ? "bg-card text-primary"
      : "text-white hover:bg-rail-group focus-visible:bg-rail-group"
  }`;
}

function childButtonClass(pinned: boolean, active: boolean): string {
  const base = pinned
    ? "flex h-rail-child w-full items-center gap-2 rounded-rail px-2 text-left"
    : "flex size-rail-child items-center justify-center rounded-rail";

  return `${base} transition-colors duration-150 ${
    active
      ? "bg-card text-primary"
      : "text-white hover:bg-primary/30 focus-visible:bg-primary/30"
  }`;
}

function Tooltip({ label }: { label: string }) {
  return (
    <span
      role="tooltip"
      className="pointer-events-none absolute left-tooltip top-1/2 z-40 -translate-y-1/2 whitespace-nowrap rounded-control bg-ink px-2.5 py-1.5 text-tooltip font-semibold text-white"
    >
      {label}
    </span>
  );
}

function RailLink({
  link,
  active,
  pinned,
  tooltip,
  onTooltip,
}: {
  link: NavLink;
  active: boolean;
  pinned: boolean;
  tooltip: TooltipState;
  onTooltip: (next: TooltipState) => void;
}) {
  const show = !pinned && tooltip?.key === link.href;

  return (
    <div className="relative flex justify-center">
      <Link
        href={link.href}
        aria-label={link.label}
        aria-current={active ? "page" : undefined}
        className={railButtonClass(pinned, active)}
        onMouseEnter={() => onTooltip({ key: link.href, label: link.label })}
        onMouseLeave={() => onTooltip(null)}
        onFocus={() => onTooltip({ key: link.href, label: link.label })}
        onBlur={() => onTooltip(null)}
        onClick={() => onTooltip(null)}
      >
        <Icon name={link.icon} />
        {pinned ? (
          <span className="truncate text-small font-semibold">{link.label}</span>
        ) : null}
      </Link>
      {show ? <Tooltip label={link.label} /> : null}
    </div>
  );
}

function RailGroup({
  group,
  activeHref,
  pinned,
  open,
  onToggle,
  tooltip,
  onTooltip,
}: {
  group: NavGroup;
  activeHref: string | null;
  pinned: boolean;
  open: boolean;
  onToggle: () => void;
  tooltip: TooltipState;
  onTooltip: (next: TooltipState) => void;
}) {
  const show = !pinned && tooltip?.key === group.id;
  const groupActive = group.children.some(
    (child) => child.href === activeHref,
  );

  return (
    <div className="relative flex flex-col gap-1">
      <div className="relative flex justify-center">
        <button
          type="button"
          aria-label={group.label}
          aria-expanded={open}
          aria-controls={`rail-group-${group.id}`}
          onClick={() => {
            onToggle();
            onTooltip(null);
          }}
          onMouseEnter={() => onTooltip({ key: group.id, label: group.label })}
          onMouseLeave={() => onTooltip(null)}
          onFocus={() => onTooltip({ key: group.id, label: group.label })}
          onBlur={() => onTooltip(null)}
          className={railButtonClass(pinned, false)}
          data-active={groupActive ? "true" : undefined}
        >
          <Icon name={group.icon} />
          {pinned ? (
            <>
              <span className="truncate text-small font-semibold">
                {group.label}
              </span>
              <Icon
                name="chevron"
                size={16}
                className={`ml-auto transition-transform duration-150 ${
                  open ? "rotate-180" : ""
                }`}
              />
            </>
          ) : null}
        </button>
        {show ? <Tooltip label={group.label} /> : null}
      </div>

      {open ? (
        <div
          id={`rail-group-${group.id}`}
          className="mx-1.5 flex flex-col gap-0.5 rounded-rail-group bg-rail-group py-1"
        >
          {group.children.map((child) => (
            <div key={child.href} className="relative flex justify-center">
              <Link
                href={child.href}
                aria-label={child.label}
                aria-current={child.href === activeHref ? "page" : undefined}
                className={childButtonClass(pinned, child.href === activeHref)}
                onMouseEnter={() =>
                  onTooltip({ key: child.href, label: child.label })
                }
                onMouseLeave={() => onTooltip(null)}
                onFocus={() =>
                  onTooltip({ key: child.href, label: child.label })
                }
                onBlur={() => onTooltip(null)}
                onClick={() => onTooltip(null)}
              >
                <Icon name={child.icon} />
                {pinned ? (
                  <span className="truncate text-small font-semibold">
                    {child.label}
                  </span>
                ) : null}
              </Link>
              {!pinned && tooltip?.key === child.href ? (
                <Tooltip label={child.label} />
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function NavRail({ entries, pinned, onTogglePin }: NavRailProps) {
  const pathname = usePathname();
  const activeHref = activeHrefFor(pathname, allHrefs(entries));

  const groups = entries.flatMap((entry) =>
    entry.kind === "group" ? [entry.group] : [],
  );
  const activeGroups = groups
    .filter((group) =>
      group.children.some((child) => child.href === activeHref),
    )
    .map((group) => group.id);
  const defaultClosed = groups
    .filter((group) => !activeGroups.includes(group.id))
    .map((group) => group.id);

  // Closed groups are remembered per route. Deriving the default during render means no
  // effect has to reset state after navigation.
  const [closedState, setClosedState] = useState<{
    path: string;
    closed: string[];
  }>({ path: pathname, closed: defaultClosed });
  const closed =
    closedState.path === pathname ? closedState.closed : defaultClosed;

  const [tooltip, setTooltip] = useState<TooltipState>(null);

  // Esc dismisses a tooltip without moving focus.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setTooltip(null);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const toggleGroup = (id: string) => {
    setClosedState({
      path: pathname,
      closed: closed.includes(id)
        ? closed.filter((entry) => entry !== id)
        : [...closed, id],
    });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-1">
      <div
        className={`flex h-rail-button items-center ${
          pinned ? "justify-between px-2" : "justify-center"
        }`}
      >
        <span className="text-rail-mark font-bold text-white">SB</span>
        {pinned ? (
          <button
            type="button"
            aria-label={strings.nav.unpin}
            aria-pressed={true}
            onClick={onTogglePin}
            className="flex size-8 items-center justify-center rounded-rail text-white transition-colors duration-150 hover:bg-rail-group"
          >
            <Icon name="pin" size={18} />
          </button>
        ) : null}
      </div>

      <nav
        aria-label={strings.nav.railLabel}
        className="flex flex-col gap-1 overflow-y-auto"
      >
        {entries.map((entry) =>
          entry.kind === "link" ? (
            <RailLink
              key={entry.link.href}
              link={entry.link}
              active={entry.link.href === activeHref}
              pinned={pinned}
              tooltip={tooltip}
              onTooltip={setTooltip}
            />
          ) : (
            <RailGroup
              key={entry.group.id}
              group={entry.group}
              activeHref={activeHref}
              pinned={pinned}
              open={!closed.includes(entry.group.id)}
              onToggle={() => toggleGroup(entry.group.id)}
              tooltip={tooltip}
              onTooltip={setTooltip}
            />
          ),
        )}
      </nav>

      <div className="mt-auto flex flex-col gap-1">
        {!pinned ? (
          <button
            type="button"
            aria-label={strings.nav.pin}
            aria-pressed={false}
            onClick={onTogglePin}
            className="flex size-rail-button items-center justify-center rounded-rail text-white transition-colors duration-150 hover:bg-rail-group"
          >
            <Icon name="pin" />
          </button>
        ) : null}

        <form
          action="/api/session/logout"
          method="post"
          className={pinned ? "" : "flex justify-center"}
        >
          <button
            type="submit"
            aria-label={strings.logout}
            className={
              pinned
                ? "flex h-rail-button w-full items-center gap-2 rounded-rail px-2 text-small font-semibold text-white transition-colors duration-150 hover:bg-rail-group"
                : "flex size-rail-button items-center justify-center rounded-rail text-white transition-colors duration-150 hover:bg-rail-group"
            }
          >
            <Icon name="logout" />
            {pinned ? <span>{strings.logout}</span> : null}
          </button>
        </form>
      </div>
    </div>
  );
}
