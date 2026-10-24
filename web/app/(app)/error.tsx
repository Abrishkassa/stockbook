"use client";

import { strings } from "@/lib/strings";

type AppErrorProps = {
  error: unknown;
  retry: () => void;
};

export default function AppError({ retry }: AppErrorProps) {
  return (
    <div className="space-y-4">
      <h1 className="text-page-title font-bold text-ink">
        {strings.errors.loadFailed}
      </h1>
      <button
        type="button"
        onClick={() => retry()}
        className="min-h-touch rounded-md bg-accent px-4 text-body font-bold text-white"
      >
        {strings.errors.retry}
      </button>
    </div>
  );
}
