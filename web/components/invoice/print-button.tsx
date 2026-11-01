"use client";

import { useStrings } from "@/lib/i18n/client";

export function PrintButton() {
  const strings = useStrings();

  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="min-h-touch rounded-control border border-line bg-card px-4 text-body font-semibold text-ink print:hidden"
    >
      {strings.invoice.print}
    </button>
  );
}
