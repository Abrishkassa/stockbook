import type { ReactNode } from "react";
import { StatusPill, type StatusPillTone } from "@/components/status-pill";

export const statusPrimaryActionClass =
  "inline-flex min-h-save items-center rounded-control bg-primary px-4 text-small font-bold text-white";

export const statusSecondaryActionClass =
  "inline-flex min-h-control items-center rounded-control border border-line px-3 text-small font-semibold text-muted";

type StatusScreenProps = {
  pill: string;
  tone?: StatusPillTone;
  title: string;
  body: string;
  helpLabel: string;
  helpText?: string;
  actions: ReactNode;
  /** Standalone pages (404 and global error) need their own full-height centring. */
  standalone?: boolean;
  alert?: boolean;
};

/**
 * One compact two-part status page for errors and missing screens: the message
 * leads, the next action sits in a quiet panel beside it on desktop.
 */
export function StatusScreen({
  pill,
  tone = "danger",
  title,
  body,
  helpLabel,
  helpText,
  actions,
  standalone = false,
  alert = false,
}: StatusScreenProps) {
  return (
    <div
      className={
        standalone
          ? "flex min-h-dvh items-center justify-center bg-page px-page py-6"
          : ""
      }
    >
      <section
        role={alert ? "alert" : undefined}
        className="mx-auto grid w-full max-w-4xl gap-3 rounded-card border border-line bg-card p-3 md:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)] md:items-center md:p-4"
      >
        <header className="min-w-0">
          <StatusPill tone={tone}>{pill}</StatusPill>
          <h1 className="mt-2 text-page-title font-bold text-ink">
            {title}
          </h1>
          <p className="mt-1 max-w-prose text-small text-muted">{body}</p>
        </header>

        <div className="rounded-control border border-line bg-page/60 p-3">
          <p className="text-small font-bold text-muted">{helpLabel}</p>
          {helpText ? (
            <p className="mt-1 text-small text-muted">{helpText}</p>
          ) : null}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {actions}
          </div>
        </div>
      </section>
    </div>
  );
}
