import type { ReactNode } from "react";

type FilterStripProps = {
  action: string;
  children: ReactNode;
  submitLabel: string;
  secondaryAction?: ReactNode;
  note?: string;
  error?: string | null;
  hiddenFields?: Record<string, string>;
  className?: string;
};

/**
 * One horizontal row of filters with its primary action. Callers pass compact
 * `flex-1` field wrappers; the strip keeps its own height at about 58px.
 */
export function FilterStrip({
  action,
  children,
  submitLabel,
  secondaryAction,
  note,
  error,
  hiddenFields,
  className = "",
}: FilterStripProps) {
  return (
    <form
      method="get"
      action={action}
      className={`rounded-card border border-line bg-card px-3 print:hidden ${className}`}
    >
      {Object.entries(hiddenFields ?? {}).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}

      <div className="flex min-h-filter-strip items-center gap-2">
        <div className="flex min-w-0 flex-1 items-end gap-2 overflow-x-auto pb-0.5 [&>*]:min-w-[8rem] [&>*]:flex-1 xl:overflow-visible xl:[&>*]:min-w-0">
          {children}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {secondaryAction}
          <button
            type="submit"
            className="min-h-save shrink-0 rounded-control bg-primary px-4 text-small font-bold text-white"
          >
            {submitLabel}
          </button>
        </div>
      </div>

      {error ? (
        <p className="mt-1 text-small font-semibold text-danger" role="alert">
          {error}
        </p>
      ) : null}

      {note ? <p className="sr-only">{note}</p> : null}
    </form>
  );
}
