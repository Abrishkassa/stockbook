"use client";

import { strings } from "@/lib/strings";

export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="min-h-control rounded-control border border-line bg-card px-3 text-small font-semibold text-ink print:hidden"
    >
      {strings.invoice.print}
    </button>
  );
}
