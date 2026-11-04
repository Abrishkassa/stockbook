"use client";

import { useEffect, useRef, useState } from "react";
import { formatQuantity } from "@/lib/quantity";
import {
  readLastSaleNotice,
  type LastSaleNotice,
} from "@/lib/saved-sale";
import { strings } from "@/lib/strings";

type SavedSaleBannerProps = {
  invoiceId: string;
};

export function SavedSaleBanner({ invoiceId }: SavedSaleBannerProps) {
  const [notice, setNotice] = useState<LastSaleNotice | null>(null);
  const loadedFor = useRef<string | null>(null);

  useEffect(() => {
    // Strict Mode runs effects twice in development. Do not consume the one-shot notice
    // on the first pass and then overwrite it with null on the second.
    if (loadedFor.current === invoiceId) return;
    loadedFor.current = invoiceId;
    setNotice(readLastSaleNotice(window.sessionStorage, invoiceId));
  }, [invoiceId]);

  if (!notice) return null;

  return (
    <section
      className="rounded-card border border-primary/20 bg-primary-tint p-3 print:hidden"
      role="status"
    >
      <h2 className="text-card-title font-bold text-primary">
        {strings.sale.saved}
      </h2>

      {notice.warnings.length > 0 ? (
        <div className="mt-2 rounded-control border border-warning-text/30 bg-warning-bg p-2 text-small text-warning-text">
          <p className="font-semibold">{strings.sale.savedWithWarning}</p>
          <ul className="mt-1 space-y-0.5">
            {notice.warnings.map((warning) => {
              const unit =
                notice.baseUnits[warning.itemId] ?? strings.sale.baseUnits;
              return (
                <li key={`${warning.itemId}-${warning.code}`}>
                  {strings.sale.savedWarning(
                    warning.name,
                    formatQuantity(warning.requested),
                    formatQuantity(warning.available),
                    formatQuantity(warning.resultingBalance),
                    unit,
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
