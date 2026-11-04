"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { StatusPill } from "@/components/status-pill";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { Field } from "@/components/ui/field";
import { FilterStrip } from "@/components/ui/filter-strip";
import { PageHeader } from "@/components/ui/page-header";
import type { CustomerSummary, PaymentListItem } from "@/lib/api/types";
import { addisToday, formatAddisDate } from "@/lib/dates";
import {
  filterPaymentsByText,
  paymentMethodLabel,
  type HistoryFilters,
} from "@/lib/history";
import { formatEtb } from "@/lib/money";
import { strings } from "@/lib/strings";

type PaymentHistoryProps = {
  payments: PaymentListItem[];
  customers: CustomerSummary[];
  filters: HistoryFilters;
  rangeError: string | null;
};

type ErrorBody = { message?: unknown };

const actionClass =
  "inline-flex min-h-remove items-center rounded-action border border-danger/40 px-2 text-small font-bold text-danger";

export function PaymentHistory({
  payments,
  customers,
  filters,
  rangeError,
}: PaymentHistoryProps) {
  const router = useRouter();
  const [voiding, setVoiding] = useState<PaymentListItem | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const visible = filterPaymentsByText(payments, filters.q);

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
          typeof body?.message === "string"
            ? body.message
            : strings.payments.voidError,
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

  const columns: DataTableColumn<PaymentListItem>[] = [
    {
      key: "date",
      header: strings.payments.columns.date,
      cell: (payment) =>
        formatAddisDate(addisToday(new Date(payment.receivedAt))),
      className: "text-muted",
      width: "7.5rem",
    },
    {
      key: "customer",
      header: strings.payments.columns.customer,
      cell: (payment) => {
        const name = payment.customerName ?? "—";
        return (
          <span className="block truncate">
            <span className="font-semibold text-ink">{name}</span>
            {payment.createdByName ? (
              <span className="text-muted">
                {" "}
                · {strings.payments.recordedBy(payment.createdByName)}
              </span>
            ) : null}
          </span>
        );
      },
      title: (payment) =>
        payment.createdByName
          ? `${payment.customerName ?? "—"} · ${strings.payments.recordedBy(
              payment.createdByName,
            )}`
          : (payment.customerName ?? "—"),
    },
    {
      key: "method",
      header: strings.payments.columns.method,
      cell: (payment) => (
        <span className="block truncate text-ink">
          {paymentMethodLabel(payment.method)}
          {payment.receivingAccountName ? (
            <span className="text-muted">
              {" "}
              · {payment.receivingAccountName}
            </span>
          ) : null}
        </span>
      ),
      title: (payment) =>
        payment.receivingAccountName
          ? `${paymentMethodLabel(payment.method)} · ${
              payment.receivingAccountName
            }`
          : paymentMethodLabel(payment.method),
      width: "11rem",
    },
    {
      key: "reference",
      header: strings.payments.columns.reference,
      cell: (payment) => (
        <span
          className="block truncate text-small text-muted"
          title={payment.reference ?? strings.payments.noReference}
        >
          {payment.reference ?? strings.payments.noReference}
        </span>
      ),
      title: (payment) => payment.reference ?? strings.payments.noReference,
      width: "9rem",
    },
    {
      key: "amount",
      header: strings.payments.columns.amount,
      numeric: true,
      cell: (payment) => (
        <span className="font-bold tabular-nums text-ink">
          {formatEtb(payment.amount)}
        </span>
      ),
      width: "7.5rem",
    },
    {
      key: "status",
      header: strings.payments.columns.status,
      cell: (payment) =>
        payment.voided ? (
          <span
            title={
              payment.voidReason
                ? strings.payments.voidedReason(payment.voidReason)
                : undefined
            }
          >
            <StatusPill tone="neutral">{strings.payments.voided}</StatusPill>
          </span>
        ) : (
          <button
            type="button"
            onClick={() => openVoid(payment)}
            className={actionClass}
          >
            {strings.payments.voidAction}
          </button>
        ),
      width: "8.5rem",
    },
  ];

  return (
    <div className="space-y-3">
      <PageHeader
        title={strings.payments.title}
        hint={strings.payments.subtitle}
        actions={
          <Link
            href="/payments/new"
            className="inline-flex min-h-save items-center rounded-control bg-primary px-3 text-small font-bold text-white"
          >
            {strings.payments.recordPayment}
          </Link>
        }
      />

      <FilterStrip
        action="/payments"
        submitLabel={strings.payments.apply}
        error={rangeError}
        secondaryAction={
          <Link
            href="/payments"
            className="inline-flex min-h-touch items-center text-small font-semibold text-primary underline xl:min-h-save"
          >
            {strings.payments.clear}
          </Link>
        }
      >
        <Field label={strings.payments.from} htmlFor="payment-from">
          <input
            id="payment-from"
            name="from"
            type="date"
            defaultValue={filters.from}
            className="min-h-control w-full rounded-rail border border-field bg-card px-2.5 text-body text-ink xl:text-small"
          />
        </Field>
        <Field label={strings.payments.to} htmlFor="payment-to">
          <input
            id="payment-to"
            name="to"
            type="date"
            defaultValue={filters.to}
            className="min-h-control w-full rounded-rail border border-field bg-card px-2.5 text-body text-ink xl:text-small"
          />
        </Field>
        <Field label={strings.payments.customer} htmlFor="payment-customer">
          <select
            id="payment-customer"
            name="customerId"
            defaultValue={filters.customerId}
            className="min-h-control w-full rounded-rail border border-field bg-card px-2.5 text-body text-ink xl:text-small"
          >
            <option value="">{strings.payments.allCustomers}</option>
            {customers.map((customer) => (
              <option key={customer.id} value={customer.id}>
                {customer.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label={strings.payments.search} htmlFor="payment-search">
          <input
            id="payment-search"
            name="q"
            type="search"
            defaultValue={filters.q}
            placeholder={strings.payments.searchPlaceholder}
            className="min-h-control w-full rounded-rail border border-field bg-card px-2.5 text-body text-ink xl:text-small"
          />
        </Field>
      </FilterStrip>

      {rangeError ? null : visible.length === 0 ? (
        <section className="rounded-card border border-line bg-card p-3">
          <h2 className="text-card-title font-bold text-ink">
            {strings.payments.emptyTitle}
          </h2>
          <p className="mt-1 text-small text-muted">
            {strings.payments.emptyBody}
          </p>
        </section>
      ) : (
        <section className="rounded-card border border-line bg-card">
          <div className="flex items-center justify-between gap-2 p-3">
            <h2 className="text-card-title font-bold text-ink">
              {strings.payments.title}
            </h2>
            <p className="shrink-0 text-small font-semibold text-muted">
              {strings.payments.count(visible.length)}
            </p>
          </div>

          <DataTable
            label={strings.payments.title}
            columns={columns}
            rows={visible}
            rowKey={(payment) => payment.id}
            className="border-t border-row"
            desktopFixed
            bare
            rowClassName={(payment) =>
              payment.voided ? "bg-page/60 opacity-70" : ""
            }
            mobileRow={(payment) => (
              <div
                className={`space-y-1.5 px-3 py-2 ${
                  payment.voided ? "opacity-60" : ""
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-small font-semibold text-ink">
                      {payment.customerName ?? "—"}
                    </p>
                    <p className="truncate text-small text-muted">
                      {formatAddisDate(
                        addisToday(new Date(payment.receivedAt)),
                      )}{" "}
                      · {paymentMethodLabel(payment.method)}
                      {payment.receivingAccountName
                        ? ` · ${payment.receivingAccountName}`
                        : ""}
                    </p>
                    <p className="truncate text-small text-muted">
                      {payment.reference ?? strings.payments.noReference}
                    </p>
                  </div>
                  <p className="shrink-0 text-small font-bold tabular-nums text-ink">
                    {formatEtb(payment.amount)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {payment.createdByName ? (
                    <span className="truncate text-small text-muted">
                      {strings.payments.recordedBy(payment.createdByName)}
                    </span>
                  ) : (
                    <span />
                  )}
                  {payment.voided ? (
                    <StatusPill tone="neutral">
                      {strings.payments.voided}
                    </StatusPill>
                  ) : (
                    <button
                      type="button"
                      onClick={() => openVoid(payment)}
                      className="inline-flex min-h-touch items-center rounded-control border border-danger/40 px-3 text-small font-bold text-danger"
                    >
                      {strings.payments.voidAction}
                    </button>
                  )}
                </div>
              </div>
            )}
          />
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
            className="w-full max-w-md rounded-card border border-line bg-card p-3 shadow-xl"
          >
            <h2
              id="payment-void-title"
              className="text-card-title font-bold text-ink"
            >
              {strings.payments.voidTitle}
            </h2>
            <p className="mt-1 text-small text-muted">
              {strings.payments.voidExplanation}
            </p>
            <p className="mt-1 text-small font-semibold text-muted">
              {voiding.customerName ?? "—"} · {formatEtb(voiding.amount)}
            </p>

            <label
              htmlFor="payment-void-reason"
              className="mt-2 block text-small font-bold text-muted"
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
              className="mt-1 min-h-control w-full rounded-control border border-line bg-card px-2.5 py-1.5 text-body text-ink xl:text-small"
            />

            {error ? (
              <p className="mt-1.5 text-small text-danger" role="alert">
                {error}
              </p>
            ) : null}

            <div className="mt-3 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setVoiding(null)}
                disabled={submitting}
                className="min-h-control rounded-control border border-line px-3 text-small font-semibold text-muted disabled:opacity-60"
              >
                {strings.payments.voidCancel}
              </button>
              <button
                type="button"
                onClick={() => void submitVoid()}
                disabled={submitting}
                className="min-h-save rounded-control bg-danger px-3 text-small font-bold text-white disabled:opacity-60"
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
