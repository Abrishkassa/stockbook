import type { ReactNode } from "react";

type ReportStateCardProps = {
  title: string;
  body: string;
  children?: ReactNode;
};

/** Loading, empty, prompt and error states share one quiet, uncluttered card. */
export function ReportStateCard({ title, body, children }: ReportStateCardProps) {
  return (
    <section className="rounded-card border border-line bg-card px-4 py-5">
      <h2 className="text-report-title font-bold text-ink">{title}</h2>
      <p className="mt-1 max-w-prose text-small text-muted">{body}</p>
      {children}
    </section>
  );
}
