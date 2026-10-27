"use client";

import { strings } from "@/lib/strings";

export function PrintButton() {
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
