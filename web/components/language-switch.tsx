"use client";

import { useState } from "react";
import { useI18n } from "@/lib/i18n/client";
import type { Locale } from "@/lib/i18n/types";

const OPTIONS: { value: Locale; key: "english" | "amharic" }[] = [
  { value: "en", key: "english" },
  { value: "am", key: "amharic" },
];

/** The cookie is the only source of truth, so a switch reloads the page. */
export function LanguageSwitch({ className = "" }: { className?: string }) {
  const { locale, strings } = useI18n();
  const [switching, setSwitching] = useState<Locale | null>(null);

  async function choose(next: Locale) {
    if (next === locale || switching !== null) return;
    setSwitching(next);
    try {
      const response = await fetch("/api/lang", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale: next }),
      });
      if (response.ok) {
        window.location.reload();
        return;
      }
    } finally {
      setSwitching(null);
    }
  }

  return (
    <div
      role="group"
      aria-label={strings.language.label}
      className={`flex flex-wrap items-center gap-1 text-small ${className}`}
    >
      {OPTIONS.map((option, index) => (
        <span key={option.value} className="contents">
          {index > 0 ? (
            <span aria-hidden="true" className="text-muted">
              |
            </span>
          ) : null}
          <button
            type="button"
            aria-pressed={locale === option.value}
            disabled={switching !== null}
            onClick={() => void choose(option.value)}
            className={`min-h-touch rounded-control px-1.5 py-1 font-semibold ${
              locale === option.value
                ? "text-primary underline decoration-2 underline-offset-4"
                : "text-muted hover:text-ink"
            } disabled:opacity-60`}
          >
            {strings.language[option.key]}
          </button>
        </span>
      ))}
    </div>
  );
}
