"use client";

import { strings } from "@/lib/strings";

type GlobalErrorProps = {
  error: unknown;
  retry: () => void;
};

/**
 * The root error boundary replaces the root layout, so it must provide its own html and
 * body tags. Styles are inline because the app stylesheet is not mounted here.
 */
export default function GlobalError({ retry }: GlobalErrorProps) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "grid",
          placeItems: "center",
          padding: "24px",
          background: "#ffffff",
          color: "#111827",
          fontFamily: '"Segoe UI", system-ui, sans-serif',
        }}
      >
        <main style={{ display: "grid", gap: "16px", maxWidth: "420px" }}>
          <h1 style={{ margin: 0, fontSize: "28px", lineHeight: 1.2 }}>
            {strings.errors.loadFailed}
          </h1>
          <button
            type="button"
            onClick={() => retry()}
            style={{
              minHeight: "48px",
              border: 0,
              borderRadius: "6px",
              background: "#0b57d0",
              color: "#ffffff",
              fontSize: "16px",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            {strings.errors.retry}
          </button>
        </main>
      </body>
    </html>
  );
}
