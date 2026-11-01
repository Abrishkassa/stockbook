"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { StatusPill } from "@/components/status-pill";
import { formatAddisDateTime } from "@/lib/dates";
import { useI18n, useStrings } from "@/lib/i18n/client";
import { localizedErrorMessage } from "@/lib/i18n/errors";

type VoidInvoicePanelProps = {
  invoiceId: string;
  canVoid: boolean;
  voided: boolean;
  voidedAt: string | null;
  voidReason: string | null;
  voidedByName: string | null;
};

type ErrorBody = { code?: unknown; message?: unknown };

export function VoidInvoicePanel({
  invoiceId,
  canVoid,
  voided,
  voidedAt,
  voidReason,
  voidedByName,
}: VoidInvoicePanelProps) {
  const router = useRouter();
  const strings = useStrings();
  const { locale } = useI18n();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (voided) {
    return (
      <section className="rounded-card border border-line bg-page p-4 md:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <StatusPill tone="neutral">{strings.invoice.voided}</StatusPill>
          <h2 className="text-body font-bold text-ink">
            {strings.invoice.voidedHeading}
          </h2>
        </div>
        <dl className="mt-3 grid gap-3 sm:grid-cols-3">
          <div>
            <dt className="text-small font-semibold text-muted">
              {strings.invoice.voidedBy}
            </dt>
            <dd className="mt-1 break-words font-semibold text-ink">
              {voidedByName ?? strings.invoice.unknownVoidedBy}
            </dd>
          </div>
          <div>
            <dt className="text-small font-semibold text-muted">
              {strings.invoice.voidedAt}
            </dt>
            <dd className="mt-1 font-semibold text-ink">
              {voidedAt ? formatAddisDateTime(voidedAt, locale) : "—"}
            </dd>
          </div>
          <div>
            <dt className="text-small font-semibold text-muted">
              {strings.invoice.voidedReason}
            </dt>
            <dd className="mt-1 whitespace-pre-wrap break-words font-semibold text-ink">
              {voidReason ?? "—"}
            </dd>
          </div>
        </dl>
        <p className="mt-3 text-small text-muted">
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
          localizedErrorMessage(
            strings,
            typeof body?.code === "string" ? body.code : null,
            typeof body?.message === "string"
              ? body.message
              : strings.invoice.voidError,
          ),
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
    <section className="rounded-card border border-danger/30 bg-danger-tint p-4 md:p-5 print:hidden">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-body font-bold text-danger">
            {strings.invoice.voidTitle}
          </h2>
          <p className="mt-2 max-w-prose text-small text-danger">
            {strings.invoice.voidExplanation}
          </p>
        </div>
        {!open ? (
          <button
            type="button"
            onClick={() => {
              setOpen(true);
              setError(null);
            }}
            className="min-h-touch rounded-control bg-danger px-4 text-body font-bold text-white"
          >
            {strings.invoice.voidAction}
          </button>
        ) : null}
      </div>

      {open ? (
        <div className="mt-4 max-w-xl">
          <label
            htmlFor="invoice-void-reason"
            className="block text-small font-semibold text-ink"
          >
            {strings.invoice.voidReasonLabel}
          </label>
          <textarea
            id="invoice-void-reason"
            value={reason}
            maxLength={500}
            rows={3}
            onChange={(event) => setReason(event.target.value)}
            placeholder={strings.invoice.voidReasonPlaceholder}
            className="mt-1.5 w-full rounded-control border border-line bg-card p-3 text-body text-ink"
          />

          {error ? (
            <p className="mt-2 text-small text-danger" role="alert">
              {error}
            </p>
          ) : null}

          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void submitVoid()}
              disabled={submitting}
              className="min-h-touch rounded-control bg-danger px-4 text-body font-bold text-white disabled:opacity-60"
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
              className="min-h-touch rounded-control border border-line bg-card px-4 text-body font-semibold text-muted disabled:opacity-60"
            >
              {strings.invoice.voidCancel}
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
