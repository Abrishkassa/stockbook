"use client";

import { strings } from "@/lib/strings";

type AppErrorProps = {
  error: unknown;
  retry: () => void;
};

export default function AppError({ retry }: AppErrorProps) {
  return (
    <div
      className="rounded-card border border-line bg-card p-5 md:p-6"
      role="alert"
    >
      <h1 className="text-page-title font-bold text-ink">
        {strings.errors.loadFailed}
      </h1>
      <p className="mt-2 text-muted">{strings.errors.retryHint}</p>
      <button
        type="button"
        onClick={() => retry()}
        className="mt-4 min-h-touch rounded-control bg-primary px-4 text-body font-bold text-white"
      >
        {strings.errors.retry}
      </button>
    </div>
  );
}
