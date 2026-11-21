import Link from "next/link";
import type { HomeRangeKey } from "@/lib/home";
import { strings } from "@/lib/strings";
import { ownerRangeOptions } from "./owner-home-data";

type PeriodSwitchProps = {
  active: HomeRangeKey;
};

/**
 * Link-based period switch. Every option is a normal navigation, so the page stays
 * server-rendered and the URL always carries the chosen range.
 */
export function PeriodSwitch({ active }: PeriodSwitchProps) {
  return (
    <nav
      aria-label={strings.home.periodLabel}
      className="inline-flex items-center rounded-control border border-line bg-card p-0.5"
    >
      {ownerRangeOptions().map((option) => {
        const isActive = option.key === active;

        return (
          <Link
            key={option.key}
            href={option.href}
            aria-current={isActive ? "page" : undefined}
            className={`inline-flex min-h-touch items-center rounded-control px-2.5 text-small font-bold transition-colors duration-150 xl:min-h-segment ${
              isActive
                ? "bg-primary text-white"
                : "text-muted hover:bg-page hover:text-ink"
            }`}
          >
            {option.label}
          </Link>
        );
      })}
    </nav>
  );
}
