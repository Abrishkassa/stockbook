import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PrintButton } from "@/components/invoice/print-button";
import { SavedSaleBanner } from "@/components/invoice/saved-sale-banner";
import { VoidInvoicePanel } from "@/components/invoice/void-invoice-panel";
import { StatusPill } from "@/components/status-pill";
import { PageHeader } from "@/components/ui/page-header";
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
import { strings } from "@/lib/strings";

type InvoicePageProps = {
  params: Promise<{ id: string }>;
};

// One job: show one saved sale without editing it.
// API calls: /api/auth/me and GET /api/invoices/{id}.
export default async function InvoicePage({ params }: InvoicePageProps) {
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

  const date = formatAddisDate(addisToday(new Date(invoice.issuedAt)));
  const showVoid = invoice.voided || user.role === ROLES.owner;

  return (
    <div className="space-y-3 print:space-y-0">
      <SavedSaleBanner invoiceId={invoice.id} />

      <PageHeader
        className="print:hidden"
        title={invoice.number}
        hint={strings.invoice.eyebrow}
        actions={
          <>
            <PrintButton />
            <Link
              href="/sale"
              className="inline-flex min-h-save items-center rounded-control bg-primary px-3 text-small font-bold text-white"
            >
              {strings.invoice.newSale}
            </Link>
          </>
        }
      />

      <div
        className={`grid gap-3 ${
          showVoid
            ? "xl:grid-cols-[minmax(0,1fr)_18rem] xl:items-start"
            : ""
        }`}
      >
        <article
          aria-labelledby="invoice-number"
          className="invoice-print rounded-card border border-line bg-card p-3"
        >
          <header className="border-b border-row pb-2">
            <p className="hidden text-small font-semibold text-muted print:block">
              {strings.appName}
            </p>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-small font-semibold text-muted">
                  {strings.invoice.eyebrow}
                </p>
                <div className="mt-0.5 flex flex-wrap items-center gap-2">
                  <h2
                    id="invoice-number"
                    className="text-report-title font-bold text-ink"
                  >
                    {invoice.number}
                  </h2>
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
              <div className="shrink-0 text-right">
                <p className="text-small font-semibold text-muted">
                  {strings.invoice.date}
                </p>
                <p className="mt-0.5 text-small font-semibold text-ink">
                  {date}
                </p>
              </div>
            </div>
          </header>

          <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5 sm:grid-cols-3">
            <div className="min-w-0">
              <dt className="text-small font-bold text-muted">
                {strings.invoice.customer}
              </dt>
              <dd className="truncate font-semibold text-ink print:overflow-visible print:whitespace-normal">
                {invoice.customerName ?? strings.invoice.walkIn}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-small font-bold text-muted">
                {strings.invoice.createdBy}
              </dt>
              <dd className="truncate font-semibold text-ink print:overflow-visible print:whitespace-normal">
                {invoice.createdByName ?? "—"}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-small font-bold text-muted">
                {strings.invoice.type}
              </dt>
              <dd className="truncate font-semibold text-ink">
                {invoice.type}
              </dd>
            </div>

            {invoice.type === "Cash" ? (
              <>
                <div className="min-w-0">
                  <dt className="text-small font-bold text-muted">
                    {strings.invoice.paymentMethod}
                  </dt>
                  <dd className="truncate font-semibold text-ink">
                    {paymentMethodLabel(invoice.paymentMethod)}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-small font-bold text-muted">
                    {strings.invoice.receivingAccount}
                  </dt>
                  <dd className="truncate font-semibold text-ink">
                    {invoice.receivingAccountName ?? "—"}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-small font-bold text-muted">
                    {strings.invoice.paymentReference}
                  </dt>
                  <dd className="truncate font-semibold text-ink">
                    {invoice.paymentReference ?? "—"}
                  </dd>
                </div>
              </>
            ) : null}
          </dl>

          <table className="mt-3 w-full table-fixed text-table">
            <thead>
              <tr className="h-table-head border-b border-row text-left text-small font-bold text-muted">
                <th scope="col" className="w-[72%] pr-2">
                  {strings.invoice.item}
                </th>
                <th scope="col" className="w-[28%] text-right">
                  {strings.invoice.total}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-row">
              {invoice.lines.map((line, index) => (
                <tr
                  key={`${line.itemId}-${index}`}
                  className="h-table-row"
                >
                  <td className="min-w-0 pr-2">
                    <p
                      className="truncate font-semibold text-ink print:overflow-visible print:whitespace-normal"
                      title={line.itemName ?? strings.invoice.unknownItem}
                    >
                      {line.itemName ?? strings.invoice.unknownItem}
                    </p>
                    <p className="truncate text-small text-muted print:overflow-visible print:whitespace-normal">
                      {formatQuantity(line.quantity)} {line.unitName} ×{" "}
                      {formatEtb(line.unitPrice)}
                    </p>
                  </td>
                  <td className="text-right font-bold tabular-nums text-ink">
                    {formatEtb(line.lineTotal)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="mt-2 flex items-end justify-between gap-2 border-t border-row pt-2">
            <span className="text-small font-semibold text-muted">
              {strings.invoice.total}
            </span>
            <span className="text-stat font-bold tabular-nums text-ink">
              {formatEtb(invoice.total)}
            </span>
          </div>
        </article>

        {showVoid ? (
          <VoidInvoicePanel
            invoiceId={invoice.id}
            canVoid={user.role === ROLES.owner}
            voided={invoice.voided}
            voidedAt={invoice.voidedAt}
            voidReason={invoice.voidReason}
            voidedByName={invoice.voidedByName}
          />
        ) : null}
      </div>
    </div>
  );
}
