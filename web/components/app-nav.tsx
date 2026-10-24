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

  const isActive = (href: string) =>
    href === "/"
      ? pathname === "/"
      : pathname === href || pathname.startsWith(`${href}/`);

  if (variant === "bottom") {
    return (
      <nav aria-label={strings.nav.primary} className="flex">
        {items.map((item) => {
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-touch flex-1 items-center justify-center px-1 text-small ${
                active ? "font-bold text-accent" : "font-semibold text-muted"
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
            className={`flex min-h-touch items-center rounded-md px-2 text-body ${
              active ? "font-bold text-accent" : "font-semibold text-muted"
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
