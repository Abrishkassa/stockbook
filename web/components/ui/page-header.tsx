import type { ReactNode } from "react";

type PageHeaderProps = {
  title: string;
  hint?: ReactNode;
  actions?: ReactNode;
  className?: string;
};

/**
 * One compact page-title row. Actions sit on the right and should be at most two.
 * The hint stays beside the title on desktop and wraps under it on phones.
 */
export function PageHeader({
  title,
  hint,
  actions,
  className = "",
}: PageHeaderProps) {
  return (
    <header
      className={`flex min-h-page-header flex-wrap items-center gap-x-3 gap-y-1 xl:flex-nowrap ${className}`}
    >
      <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <h1
          title={title}
          className="max-w-full truncate text-page-title font-bold text-ink"
        >
          {title}
        </h1>
        {hint ? (
          <p className="min-w-0 truncate text-small text-muted">{hint}</p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {actions}
        </div>
      ) : null}
    </header>
  );
}
