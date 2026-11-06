import type { ReactNode } from "react";

export const fieldLabelClass = "block text-small font-bold text-muted";

export const fieldInputClass =
  "min-h-control w-full rounded-rail border border-field bg-card px-2.5 text-body text-ink disabled:bg-page disabled:text-muted xl:text-small";

export const fieldErrorClass = "mt-1 text-small font-semibold text-danger";

type FieldProps = {
  label: string;
  htmlFor?: string;
  error?: string | null;
  hint?: string;
  children: ReactNode;
  className?: string;
};

/** A 12px bold label above a min-height control, with an error line below. */
export function Field({
  label,
  htmlFor,
  error,
  hint,
  children,
  className = "",
}: FieldProps) {
  return (
    <div className={`min-w-0 ${className}`}>
      <label htmlFor={htmlFor} className={fieldLabelClass}>
        {label}
      </label>
      <div className="mt-1">{children}</div>
      {error ? (
        <p className={fieldErrorClass} role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="mt-1 text-small text-muted">{hint}</p>
      ) : null}
    </div>
  );
}
