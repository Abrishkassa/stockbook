"use client";

import "./globals.css";
import {
  StatusScreen,
  statusPrimaryActionClass,
} from "@/components/system/status-screen";
import { strings } from "@/lib/strings";

type GlobalErrorProps = {
  error: unknown;
  retry: () => void;
};

/**
 * The root error boundary replaces the root layout, so it must provide its own
 * html and body tags. It imports the app stylesheet explicitly because global
 * styles are not inherited by this boundary.
 */
export default function GlobalError({ retry }: GlobalErrorProps) {
  return (
    <html lang="en">
      <body className="bg-page text-ink">
        <StatusScreen
          standalone
          alert
          pill={strings.errors.pill}
          title={strings.errors.title}
          body={strings.errors.retryHint}
          helpLabel={strings.errors.helpLabel}
          helpText={strings.errors.helpText}
          actions={
            <button
              type="button"
              onClick={() => retry()}
              className={statusPrimaryActionClass}
            >
              {strings.errors.retry}
            </button>
          }
        />
      </body>
    </html>
  );
}
