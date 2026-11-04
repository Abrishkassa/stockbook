import type { ReactNode } from "react";
import { FilterStrip } from "@/components/ui/filter-strip";
import { strings } from "@/lib/strings";

export const filterLabelClass =
  "block truncate text-small font-bold text-muted";

export const filterInputClass =
  "mt-1 min-h-control w-full rounded-rail border border-field bg-card px-2.5 text-body text-ink disabled:bg-page disabled:text-muted xl:text-small";

export const filterCheckClass =
  "flex min-h-touch items-center gap-2 text-small font-semibold text-ink xl:min-h-control";

type FilterCardProps = {
  action: string;
  children: ReactNode;
  note?: string;
  error?: string | null;
};

/**
 * Filters first, report second. The hidden preview flag means a plain GET form navigates
 * to a URL that runs the report, so the back button and shared links both work.
 */
export function FilterCard({ action, children, note, error }: FilterCardProps) {
  return (
    <FilterStrip
      action={action}
      submitLabel={strings.reports.preview}
      hiddenFields={{ preview: "1" }}
      note={note ?? strings.reports.filterNote}
      error={error}
    >
      {children}
    </FilterStrip>
  );
}
