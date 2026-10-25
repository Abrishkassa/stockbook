"use client";

import "./globals.css";
import { strings } from "@/lib/strings";

type GlobalErrorProps = {
  error: unknown;
  retry: () => void;
};

/**
 * The root error boundary replaces the root layout, so it must provide its own html and
 * body tags. It imports the app stylesheet explicitly because global styles are not
 * inherited by this boundary.
 */
export default function GlobalError({ retry }: GlobalErrorProps) {
  return (
    <html lang="en">
      <body className="bg-page text-ink">
        <main className="flex min-h-dvh items-center justify-center px-page py-8">
          <div
            className="w-full max-w-md rounded-card border border-line bg-card p-5 md:p-6"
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
        </main>
      </body>
    </html>
  );
}
