"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { NavItem } from "@/lib/navigation";
import { strings } from "@/lib/strings";

type AppNavProps = {
  items: NavItem[];
  variant: "sidebar" | "bottom";
};

export function AppNav({ items, variant }: AppNavProps) {
  const pathname = usePathname();

  const activeHref = items
    .filter((item) =>
      item.href === "/"
        ? pathname === "/"
        : pathname === item.href || pathname.startsWith(`${item.href}/`),
    )
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;

  const isActive = (href: string) => href === activeHref;

  if (variant === "bottom") {
    return (
      <nav
        aria-label={strings.nav.primary}
        className="flex overflow-x-auto"
      >
        {items.map((item) => {
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-touch min-w-[4.5rem] flex-1 items-center justify-center whitespace-nowrap px-1 text-small ${
                active ? "font-bold text-primary" : "font-semibold text-muted"
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
    );
  }

  return (
    <nav
      aria-label={strings.nav.primary}
      className="mt-8 flex flex-col gap-1"
    >
      {items.map((item) => {
        const active = isActive(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`flex min-h-touch items-center rounded-control px-3 text-body ${
              active
                ? "bg-card font-bold text-primary"
                : "font-semibold text-primary-tint hover:bg-primary-tint/10"
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
