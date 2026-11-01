"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { StatusPill } from "@/components/status-pill";
import type { CustomerSummary, PaymentListItem } from "@/lib/api/types";
import { addisToday, formatAddisDate } from "@/lib/dates";
import {
  filterPaymentsByText,
  paymentMethodLabel,
  type HistoryFilters,
} from "@/lib/history";
import { formatEtb } from "@/lib/money";
import { fmt } from "@/lib/i18n";
import { useI18n, useStrings } from "@/lib/i18n/client";
import { localizedErrorMessage } from "@/lib/i18n/errors";

type PaymentHistoryProps = {
  payments: PaymentListItem[];
  customers: CustomerSummary[];
  filters: HistoryFilters;
  rangeError: string | null;
};

type ErrorBody = { code?: unknown; message?: unknown };

export function PaymentHistory({
  payments,
  customers,
  filters,
  rangeError,
}: PaymentHistoryProps) {
  const strings = useStrings();
  const { locale } = useI18n();
  const router = useRouter();
  const [voiding, setVoiding] = useState<PaymentListItem | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const visible = filterPaymentsByText(payments, filters.q, locale, strings);

  function openVoid(payment: PaymentListItem) {
    setVoiding(payment);
    setReason("");
    setError(null);
  }

  async function submitVoid() {
    if (!voiding || submitting) return;

    const trimmed = reason.trim();
    if (!trimmed || trimmed.length > 500) {
      setError(strings.payments.voidReasonRequired);
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const response = await fetch(
        `/api/payments/${encodeURIComponent(voiding.id)}/void`,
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
              : strings.payments.voidError,
          ),
        );
        return;
      }

      setVoiding(null);
      setReason("");
      router.refresh();
    } catch {
      setError(strings.errors.backendUnavailable);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-small font-semibold text-primary">
            {strings.payments.eyebrow}
          </p>
          <h1 className="mt-1 text-page-title font-bold text-ink">
            {strings.payments.title}
          </h1>
          <p className="mt-2 max-w-prose text-muted">
            {strings.payments.subtitle}
          </p>
        </div>
        <Link
          href="/payments/new"
          className="inline-flex min-h-touch items-center rounded-control bg-primary px-4 text-body font-bold text-white"
        >
          {strings.payments.recordPayment}
        </Link>
      </header>

      <form
        method="get"
        action="/payments"
        className="rounded-card border border-line bg-card p-4 md:p-5"
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-body font-bold text-ink">
            {strings.payments.filtersTitle}
          </h2>
          <Link
            href="/payments"
            className="inline-flex min-h-touch items-center text-small font-semibold text-primary underline"
          >
            {strings.payments.clear}
          </Link>
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div>
            <label
              htmlFor="payment-from"
              className="block text-small font-semibold text-ink"
            >
              {strings.payments.from}
            </label>
            <input
              id="payment-from"
              name="from"
              type="date"
              defaultValue={filters.from}
              className="mt-1.5 h-12 w-full rounded-control border border-line bg-card px-3 text-body text-ink"
            />
          </div>
          <div>
            <label
              htmlFor="payment-to"
              className="block text-small font-semibold text-ink"
            >
              {strings.payments.to}
            </label>
            <input
              id="payment-to"
              name="to"
              type="date"
              defaultValue={filters.to}
              className="mt-1.5 h-12 w-full rounded-control border border-line bg-card px-3 text-body text-ink"
            />
          </div>
          <div>
            <label
              htmlFor="payment-customer"
              className="block text-small font-semibold text-ink"
            >
              {strings.payments.customer}
            </label>
            <select
              id="payment-customer"
              name="customerId"
              defaultValue={filters.customerId}
              className="mt-1.5 h-12 w-full rounded-control border border-line bg-card px-3 text-body text-ink"
            >
              <option value="">{strings.payments.allCustomers}</option>
              {customers.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="payment-search"
              className="block text-small font-semibold text-ink"
            >
              {strings.payments.search}
            </label>
            <input
              id="payment-search"
              name="q"
              type="search"
              defaultValue={filters.q}
              placeholder={strings.payments.searchPlaceholder}
              className="mt-1.5 h-12 w-full rounded-control border border-line bg-card px-3 text-body text-ink"
            />
          </div>
        </div>

        {rangeError ? (
          <p className="mt-3 text-small text-danger" role="alert">
            {rangeError}
          </p>
        ) : null}

        <button
          type="submit"
          className="mt-4 min-h-touch rounded-control bg-primary px-4 text-body font-bold text-white"
        >
          {strings.payments.apply}
        </button>
      </form>

      {rangeError ? null : visible.length === 0 ? (
        <div className="rounded-card border border-line bg-card p-5 md:p-6">
          <h2 className="text-body font-bold text-ink">
            {strings.payments.emptyTitle}
          </h2>
          <p className="mt-1 text-muted">{strings.payments.emptyBody}</p>
        </div>
      ) : (
        <section className="rounded-card border border-line bg-card p-4 md:p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-body font-bold text-ink">
              {strings.payments.title}
            </h2>
            <p className="text-small font-semibold text-muted">
              {fmt(strings.payments.count, { count: visible.length })}
            </p>
          </div>

          <div className="mt-3 hidden overflow-x-auto md:block">
            <table className="w-full text-table">
              <thead>
                <tr className="border-b border-row text-left text-small text-muted">
                  <th className="pb-2 pr-3 font-semibold">
                    {strings.payments.columns.date}
                  </th>
                  <th className="pb-2 pr-3 font-semibold">
                    {strings.payments.columns.customer}
                  </th>
                  <th className="pb-2 pr-3 font-semibold">
                    {strings.payments.columns.method}
                  </th>
                  <th className="pb-2 pr-3 font-semibold">
                    {strings.payments.columns.reference}
                  </th>
                  <th className="pb-2 pr-3 text-right font-semibold">
                    {strings.payments.columns.amount}
                  </th>
                  <th className="pb-2 font-semibold">
                    {strings.payments.columns.status}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-row">
                {visible.map((payment) => (
                  <tr
                    key={payment.id}
                    className={payment.voided ? "bg-page/60 text-muted" : ""}
                  >
                    <td className="py-3 pr-3 align-top text-muted">
                      {formatAddisDate(
                        addisToday(new Date(payment.receivedAt)),
                        locale,
                      )}
                    </td>
                    <td className="py-3 pr-3 align-top">
                      <p className="font-semibold text-ink">
                        {payment.customerName ?? "—"}
                      </p>
                      {payment.createdByName ? (
                        <p className="mt-1 text-small text-muted">
                          {fmt(strings.payments.recordedBy, {
                            name: payment.createdByName,
                          })}
                        </p>
                      ) : null}
                    </td>
                    <td className="py-3 pr-3 align-top text-muted">
                      <p>{paymentMethodLabel(payment.method, strings)}</p>
                      {payment.receivingAccountName ? (
                        <p className="mt-1 text-small">
                          {payment.receivingAccountName}
                        </p>
                      ) : null}
                    </td>
                    <td className="py-3 pr-3 align-top text-muted">
                      {payment.reference ?? strings.payments.noReference}
                    </td>
                    <td className="py-3 pr-3 text-right align-top font-bold tabular-nums text-ink">
                      {formatEtb(payment.amount, locale)}
                    </td>
                    <td className="py-3 align-top">
                      <div className="space-y-2">
                        {payment.voided ? (
                          <>
                            <StatusPill tone="neutral">
                              {strings.payments.voided}
                            </StatusPill>
                            {payment.voidReason ? (
                              <p className="max-w-xs whitespace-pre-wrap break-words text-small text-muted">
                                {fmt(strings.payments.voidedReason, {
                                  reason: payment.voidReason,
                                })}
                              </p>
                            ) : null}
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openVoid(payment)}
                            className="min-h-touch rounded-control border border-danger/40 px-3 text-small font-bold text-danger"
                          >
                            {strings.payments.voidAction}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="mt-3 divide-y divide-row md:hidden">
            {visible.map((payment) => (
              <li
                key={payment.id}
                className={`py-3 ${payment.voided ? "opacity-60" : ""}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="break-words font-semibold text-ink">
                      {payment.customerName ?? "—"}
                    </p>
                    <p className="mt-1 text-small text-muted">
                      {formatAddisDate(
                        addisToday(new Date(payment.receivedAt)),
                        locale,
                      )}{" "}
                      · {paymentMethodLabel(payment.method, strings)}
                      {payment.receivingAccountName
                        ? ` · ${payment.receivingAccountName}`
                        : ""}
                    </p>
                    <p className="mt-1 break-words text-small text-muted">
                      {payment.reference ?? strings.payments.noReference}
                    </p>
                  </div>
                  <p className="shrink-0 font-bold tabular-nums text-ink">
                    {formatEtb(payment.amount, locale)}
                  </p>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {payment.voided ? (
                    <>
                      <StatusPill tone="neutral">
                        {strings.payments.voided}
                      </StatusPill>
                      {payment.voidReason ? (
                        <span className="break-words text-small text-muted">
                          {fmt(strings.payments.voidedReason, {
                            reason: payment.voidReason,
                          })}
                        </span>
                      ) : null}
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => openVoid(payment)}
                      className="min-h-touch rounded-control border border-danger/40 px-3 text-small font-bold text-danger"
                    >
                      {strings.payments.voidAction}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {voiding ? (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-ink/40 p-4"
          role="presentation"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="payment-void-title"
            className="w-full max-w-lg rounded-card border border-line bg-card p-5 shadow-xl"
          >
            <h2
              id="payment-void-title"
              className="text-page-title font-bold text-ink"
            >
              {strings.payments.voidTitle}
            </h2>
            <p className="mt-2 text-muted">
              {strings.payments.voidExplanation}
            </p>
            <p className="mt-2 text-small font-semibold text-muted">
              {voiding.customerName ?? "—"} · {formatEtb(voiding.amount, locale)}
            </p>

            <label
              htmlFor="payment-void-reason"
              className="mt-4 block text-small font-semibold text-ink"
            >
              {strings.payments.voidReasonLabel}
            </label>
            <textarea
              id="payment-void-reason"
              value={reason}
              maxLength={500}
              rows={3}
              onChange={(event) => setReason(event.target.value)}
              placeholder={strings.payments.voidReasonPlaceholder}
              className="mt-1.5 w-full rounded-control border border-line bg-card p-3 text-body text-ink"
            />

            {error ? (
              <p className="mt-2 text-small text-danger" role="alert">
                {error}
              </p>
            ) : null}

            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setVoiding(null)}
                disabled={submitting}
                className="min-h-touch rounded-control border border-line px-4 text-body font-semibold text-muted disabled:opacity-60"
              >
                {strings.payments.voidCancel}
              </button>
              <button
                type="button"
                onClick={() => void submitVoid()}
                disabled={submitting}
                className="min-h-touch rounded-control bg-danger px-4 text-body font-bold text-white disabled:opacity-60"
              >
                {submitting
                  ? strings.payments.voiding
                  : strings.payments.voidSubmit}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
