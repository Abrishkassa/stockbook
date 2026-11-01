import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PrintButton } from "@/components/invoice/print-button";
import { SavedSaleBanner } from "@/components/invoice/saved-sale-banner";
import { VoidInvoicePanel } from "@/components/invoice/void-invoice-panel";
import { StatusPill } from "@/components/status-pill";
import type { InvoiceDetail } from "@/lib/api/types";
import { addisToday, formatAddisDate } from "@/lib/dates";
import { formatEtb } from "@/lib/money";
import { paymentMethodLabel } from "@/lib/payment-methods";
import { formatQuantity } from "@/lib/quantity";
import { OWNER_SALES_ACCOUNTANT, ROLES } from "@/lib/roles";
import { ApiRequestError } from "@/lib/server/backend";
import { UnauthorizedError } from "@/lib/server/errors";
import { getInvoice } from "@/lib/server/invoices";
import { requireSession } from "@/lib/server/session";
import { getRequestI18n } from "@/lib/i18n/server";

type InvoicePageProps = {
  params: Promise<{ id: string }>;
};

// One job: show one saved sale without editing it.
// API calls: /api/auth/me and GET /api/invoices/{id}.
export default async function InvoicePage({ params }: InvoicePageProps) {
  const { strings, locale } = await getRequestI18n();
  const { token, user } = await requireSession(OWNER_SALES_ACCOUNTANT);
  const { id } = await params;

  let invoice: InvoiceDetail;
  try {
    invoice = await getInvoice(token, id);
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      redirect("/api/session/expired");
    }
    if (error instanceof ApiRequestError && error.status === 403) {
      redirect("/forbidden");
    }
    if (error instanceof ApiRequestError && error.status === 404) {
      notFound();
    }
    throw error;
  }

  const date = formatAddisDate(addisToday(new Date(invoice.issuedAt)), locale);

  return (
    <div className="space-y-5">
      <SavedSaleBanner invoiceId={invoice.id} />

      <div className="flex flex-wrap items-start justify-between gap-3 print:hidden">
        <header>
          <p className="text-small font-semibold text-primary">
            {strings.invoice.eyebrow}
          </p>
          <h1 className="mt-1 text-page-title font-bold text-ink">
            {invoice.number}
          </h1>
        </header>
        <div className="flex flex-wrap gap-2">
          <PrintButton />
          <Link
            href="/sale"
            className="inline-flex min-h-touch items-center rounded-control bg-primary px-4 text-body font-bold text-white"
          >
            {strings.invoice.newSale}
          </Link>
        </div>
      </div>

      <article
        aria-labelledby="invoice-number"
        className="invoice-print rounded-card border border-line bg-card p-5 md:p-8"
      >
        <header className="border-b border-row pb-4">
          <p className="hidden text-small font-semibold text-muted print:block">
            {strings.appName}
          </p>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-small font-semibold text-muted">
                {strings.invoice.eyebrow}
              </p>
              <h2
                id="invoice-number"
                className="mt-1 text-page-title font-bold text-ink"
              >
                {invoice.number}
              </h2>
              <div className="mt-2 flex flex-wrap gap-2">
                <StatusPill
                  tone={invoice.type === "Cash" ? "success" : "neutral"}
                >
                  {invoice.type}
                </StatusPill>
                {invoice.voided ? (
                  <StatusPill tone="neutral">
                    {strings.invoice.voided}
                  </StatusPill>
                ) : null}
              </div>
            </div>
            <div className="text-left sm:text-right">
              <p className="text-small font-semibold text-muted">
                {strings.invoice.date}
              </p>
              <p className="mt-1 font-semibold text-ink">{date}</p>
            </div>
          </div>
        </header>

        <dl className="mt-4 grid gap-4 sm:grid-cols-3">
          <div>
            <dt className="text-small font-semibold text-muted">
              {strings.invoice.customer}
            </dt>
            <dd className="mt-1 break-words font-semibold text-ink">
              {invoice.customerName ?? strings.invoice.walkIn}
            </dd>
          </div>
          <div>
            <dt className="text-small font-semibold text-muted">
              {strings.invoice.createdBy}
            </dt>
            <dd className="mt-1 break-words font-semibold text-ink">
              {invoice.createdByName ?? "—"}
            </dd>
          </div>
          <div>
            <dt className="text-small font-semibold text-muted">
              {strings.invoice.type}
            </dt>
            <dd className="mt-1 font-semibold text-ink">{invoice.type}</dd>
          </div>
        </dl>

        {invoice.type === "Cash" ? (
          <dl className="mt-4 grid gap-4 border-t border-row pt-4 sm:grid-cols-3">
            <div>
              <dt className="text-small font-semibold text-muted">
                {strings.invoice.paymentMethod}
              </dt>
              <dd className="mt-1 font-semibold text-ink">
                {paymentMethodLabel(invoice.paymentMethod, strings)}
              </dd>
            </div>
            <div>
              <dt className="text-small font-semibold text-muted">
                {strings.invoice.receivingAccount}
              </dt>
              <dd className="mt-1 break-words font-semibold text-ink">
                {invoice.receivingAccountName ?? "—"}
              </dd>
            </div>
            <div>
              <dt className="text-small font-semibold text-muted">
                {strings.invoice.paymentReference}
              </dt>
              <dd className="mt-1 break-words font-semibold text-ink">
                {invoice.paymentReference ?? "—"}
              </dd>
            </div>
          </dl>
        ) : null}

        <table className="mt-6 w-full table-fixed text-table">
          <thead>
            <tr className="border-b border-row text-left text-small text-muted">
              <th scope="col" className="w-[68%] pb-2 pr-3 font-semibold">
                {strings.invoice.item}
              </th>
              <th
                scope="col"
                className="w-[32%] pb-2 text-right font-semibold"
              >
                {strings.invoice.total}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-row">
            {invoice.lines.map((line, index) => (
              <tr key={`${line.itemId}-${index}`}>
                <td className="py-3 pr-3 align-top">
                  <p className="break-words font-semibold text-ink">
                    {line.itemName ?? strings.invoice.unknownItem}
                  </p>
                  <p className="mt-1 text-small text-muted">
                    {formatQuantity(line.quantity)} {line.unitName} ×{" "}
                    {formatEtb(line.unitPrice, locale)}
                  </p>
                </td>
                <td className="py-3 text-right align-top font-bold tabular-nums text-ink">
                  {formatEtb(line.lineTotal, locale)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-5 flex items-end justify-between gap-3 border-t border-row pt-4">
          <span className="text-body font-semibold text-muted">
            {strings.invoice.total}
          </span>
          <span className="text-stat font-bold tabular-nums text-ink">
            {formatEtb(invoice.total, locale)}
          </span>
        </div>
      </article>

      <VoidInvoicePanel
        invoiceId={invoice.id}
        canVoid={user.role === ROLES.owner}
        voided={invoice.voided}
        voidedAt={invoice.voidedAt}
        voidReason={invoice.voidReason}
        voidedByName={invoice.voidedByName}
      />
    </div>
  );
}
