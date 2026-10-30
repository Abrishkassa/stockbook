import type { ReactNode } from "react";

export type StatusPillTone = "danger" | "warning" | "success" | "neutral";

const toneClasses: Record<StatusPillTone, string> = {
  danger: "bg-danger-tint text-danger",
  warning: "bg-warning-bg text-warning-text",
  success: "bg-primary-tint text-primary",
  neutral: "bg-page text-muted",
};

type StatusPillProps = {
  tone: StatusPillTone;
  children: ReactNode;
};

export function StatusPill({ tone, children }: StatusPillProps) {
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-small font-semibold ${toneClasses[tone]}`}
    >
      {children}
    </span>
  );
}
