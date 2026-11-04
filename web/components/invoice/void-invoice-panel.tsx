"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { StatusPill } from "@/components/status-pill";
import { formatAddisDateTime } from "@/lib/dates";
import { strings } from "@/lib/strings";

type VoidInvoicePanelProps = {
  invoiceId: string;
  canVoid: boolean;
  voided: boolean;
  voidedAt: string | null;
  voidReason: string | null;
  voidedByName: string | null;
};

type ErrorBody = { message?: unknown };

export function VoidInvoicePanel({
  invoiceId,
  canVoid,
  voided,
  voidedAt,
  voidReason,
  voidedByName,
}: VoidInvoicePanelProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (voided) {
    return (
      <section className="rounded-card border border-line bg-page p-3 print:hidden">
        <div className="flex flex-wrap items-center gap-2">
          <StatusPill tone="neutral">{strings.invoice.voided}</StatusPill>
          <h2 className="text-card-title font-bold text-ink">
            {strings.invoice.voidedHeading}
          </h2>
        </div>
        <dl className="mt-2 space-y-1.5">
          <div>
            <dt className="text-small font-bold text-muted">
              {strings.invoice.voidedBy}
            </dt>
            <dd className="break-words font-semibold text-ink">
              {voidedByName ?? strings.invoice.unknownVoidedBy}
            </dd>
          </div>
          <div>
            <dt className="text-small font-bold text-muted">
              {strings.invoice.voidedAt}
            </dt>
            <dd className="font-semibold text-ink">
              {voidedAt ? formatAddisDateTime(voidedAt) : "—"}
            </dd>
          </div>
          <div>
            <dt className="text-small font-bold text-muted">
              {strings.invoice.voidedReason}
            </dt>
            <dd className="whitespace-pre-wrap break-words font-semibold text-ink">
              {voidReason ?? "—"}
            </dd>
          </div>
        </dl>
        <p className="mt-2 text-small text-muted">
          {strings.invoice.voidedNotice}
        </p>
      </section>
    );
  }

  if (!canVoid) return null;

  async function submitVoid() {
    if (submitting) return;

    const trimmed = reason.trim();
    if (!trimmed || trimmed.length > 500) {
      setError(strings.invoice.voidReasonRequired);
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const response = await fetch(
        `/api/invoices/${encodeURIComponent(invoiceId)}/void`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason: trimmed }),
        },
      );

      if (response.status === 401) {
        router.push("/api/session/expired");
        return;
      }

      if (!response.ok) {
        const body = (await response
          .json()
          .catch(() => null)) as ErrorBody | null;
        setError(
          typeof body?.message === "string"
            ? body.message
            : strings.invoice.voidError,
        );
        return;
      }

      setOpen(false);
      setReason("");
      router.refresh();
    } catch {
      setError(strings.errors.backendUnavailable);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="rounded-card border border-danger/30 bg-danger-tint p-3 print:hidden">
      <h2 className="text-card-title font-bold text-danger">
        {strings.invoice.voidTitle}
      </h2>
      <p className="mt-1 text-small text-danger">
        {strings.invoice.voidExplanation}
      </p>

      {!open ? (
        <button
          type="button"
          onClick={() => {
            setOpen(true);
            setError(null);
          }}
          className="mt-2 min-h-save w-full rounded-control bg-danger px-3 text-small font-bold text-white"
        >
          {strings.invoice.voidAction}
        </button>
      ) : (
        <div className="mt-2">
          <label
            htmlFor="invoice-void-reason"
            className="block text-small font-bold text-muted"
          >
            {strings.invoice.voidReasonLabel}
          </label>
          <textarea
            id="invoice-void-reason"
            value={reason}
            maxLength={500}
            rows={2}
            onChange={(event) => setReason(event.target.value)}
            placeholder={strings.invoice.voidReasonPlaceholder}
            className="mt-1 w-full rounded-control border border-line bg-card px-2.5 py-1.5 text-body text-ink xl:text-small"
          />

          {error ? (
            <p className="mt-1.5 text-small text-danger" role="alert">
              {error}
            </p>
          ) : null}

          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void submitVoid()}
              disabled={submitting}
              className="min-h-save rounded-control bg-danger px-3 text-small font-bold text-white disabled:opacity-60"
            >
              {submitting ? strings.invoice.voiding : strings.invoice.voidSubmit}
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setError(null);
              }}
              disabled={submitting}
              className="min-h-control rounded-control border border-line bg-card px-3 text-small font-semibold text-muted disabled:opacity-60"
            >
              {strings.invoice.voidCancel}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
