import Link from "next/link";
import { StatusPill } from "@/components/status-pill";
import { strings } from "@/lib/strings";

export default function InvoiceNotFound() {
  return (
    <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr] lg:items-center">
      <header>
        <StatusPill tone="danger">{strings.invoice.notFoundTitle}</StatusPill>
        <h1 className="mt-3 text-page-title font-bold text-ink">
          {strings.invoice.notFoundTitle}
        </h1>
        <p className="mt-2 max-w-prose text-muted">
          {strings.invoice.notFoundBody}
        </p>
      </header>

      <div className="rounded-card border border-line bg-card p-5 md:p-6">
        <Link
          href="/"
          className="inline-flex min-h-touch items-center rounded-control bg-primary px-4 text-body font-bold text-white"
        >
          {strings.invoice.backHome}
        </Link>
      </div>
    </div>
  );
}
