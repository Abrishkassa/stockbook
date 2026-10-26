import Link from "next/link";
import { strings } from "@/lib/strings";

export function CustomerNotFound() {
  return (
    <section className="rounded-card border border-line bg-card p-5 md:p-6">
      <h1 className="text-page-title font-bold text-ink">
        {strings.customers.ledger.notFoundTitle}
      </h1>
      <p className="mt-2 text-muted">
        {strings.customers.ledger.notFoundBody}
      </p>
      <Link
        href="/customers"
        className="mt-4 inline-flex min-h-touch items-center rounded-control bg-primary px-4 text-body font-bold text-white"
      >
        {strings.customers.ledger.backToCustomers}
      </Link>
    </section>
  );
}
