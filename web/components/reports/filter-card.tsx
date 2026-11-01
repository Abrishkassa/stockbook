import type { ReactNode } from "react";
import { fmt } from "@/lib/i18n";
import { getRequestI18n } from "@/lib/i18n/server";

export const filterLabelClass =
  "block text-report-meta font-bold text-muted";

export const filterInputClass =
  "mt-1 h-report-field w-full rounded-rail border border-field bg-card px-2.5 text-small text-ink disabled:bg-page disabled:text-muted";

export const filterCheckClass =
  "mt-1 flex min-h-rail-child items-center gap-2 text-small font-semibold text-ink";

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
export async function FilterCard({ action, children, note, error }: FilterCardProps) {
  const { strings, locale } = await getRequestI18n();
  return (
    <form
      method="get"
      action={action}
      className="rounded-card border border-line bg-card px-4 py-3.5 print:hidden"
    >
      <input type="hidden" name="preview" value="1" />

      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-report-title font-bold text-ink">
            {strings.reports.filters}
          </h2>
          <div className="mt-2 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {children}
          </div>
        </div>

        <button
          type="submit"
          className="h-report-preview rounded-rail bg-primary px-5 text-small font-bold text-white"
        >
          {strings.reports.preview}
        </button>
      </div>

      {error ? (
        <p className="mt-2 text-small font-semibold text-danger" role="alert">
          {error}
        </p>
      ) : null}

      <p className="mt-2 text-report-meta text-muted">
        {note ?? strings.reports.filterNote}
      </p>
    </form>
  );
}
