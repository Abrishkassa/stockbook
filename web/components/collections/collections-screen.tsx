"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { StatusPill } from "@/components/status-pill";
import type {
  CollectionCurrent,
  CollectionLine,
  CollectionSubmission,
  CollectionTotals,
} from "@/lib/api/types";
import {
  differenceText,
  differenceTone,
  filterSubmissionsByPerson,
  peopleFromSubmissions,
  type CollectionFilters,
} from "@/lib/collections";
import { formatAddisDateTime } from "@/lib/dates";
import { formatEtb } from "@/lib/money";
import {
  createIdempotencyKey,
  IDEMPOTENCY_HEADER,
} from "@/lib/idempotency";
import { paymentMethodLabel } from "@/lib/payment-methods";
import { fmt } from "@/lib/i18n";
import { useI18n, useStrings } from "@/lib/i18n/client";
import { localizedErrorMessage } from "@/lib/i18n/errors";
import type { Locale, Strings } from "@/lib/i18n/types";

type CollectionsScreenProps = {
  current: CollectionCurrent;
  submissions: CollectionSubmission[];
  filters: CollectionFilters;
  rangeError: string | null;
  canConfirm: boolean;
};

type ApiErrorBody = { code?: unknown; message?: unknown };

const DECLARED = /^\d+(\.\d{1,2})?$/;

function CollectionLineTable({
  lines,
  strings,
  locale,
}: {
  lines: CollectionLine[];
  strings: Strings;
  locale: Locale;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-table">
        <thead>
          <tr className="border-b border-row text-left text-small text-muted">
            <th className="pb-2 pr-3 font-semibold">
              {strings.collections.columns.time}
            </th>
            <th className="pb-2 pr-3 font-semibold">
              {strings.collections.columns.item}
            </th>
            <th className="pb-2 pr-3 font-semibold">
              {strings.collections.columns.method}
            </th>
            <th className="pb-2 pr-3 font-semibold">
              {strings.collections.columns.reference}
            </th>
            <th className="pb-2 text-right font-semibold">
              {strings.collections.columns.amount}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-row">
          {lines.map((line) => (
            <tr key={`${line.kind}-${line.id}`}>
              <td className="py-2 pr-3 align-top text-small text-muted">
                {formatAddisDateTime(line.occurredAt, locale)}
              </td>
              <td className="py-2 pr-3 align-top">
                <p className="font-semibold text-ink">
                  {strings.collections.kinds[line.kind]}
                  {line.number ? ` · ${line.number}` : ""}
                </p>
                <p className="mt-0.5 text-small text-muted">
                  {line.customerName ?? strings.collections.noCustomer}
                </p>
              </td>
              <td className="py-2 pr-3 align-top text-small text-muted">
                <p>{paymentMethodLabel(line.method)}</p>
                {line.receivingAccountName ? (
                  <p className="mt-0.5">{line.receivingAccountName}</p>
                ) : null}
              </td>
              <td className="py-2 pr-3 align-top text-small text-muted">
                {line.reference ?? strings.collections.noReference}
              </td>
              <td className="py-2 text-right align-top font-semibold tabular-nums text-ink">
                {formatEtb(line.amount, locale)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Totals({
  totals,
  strings,
  locale,
}: {
  totals: CollectionTotals;
  strings: Strings;
  locale: Locale;
}) {
  return (
    <div className="space-y-2 text-small">
      <div className="flex justify-between gap-3">
        <span className="text-muted">{strings.collections.cash}</span>
        <span className="font-semibold tabular-nums text-ink">
          {formatEtb(totals.cash, locale)}
        </span>
      </div>
      {totals.bank.map((total) => (
        <div
          key={`bank-${total.receivingAccountId ?? "none"}`}
          className="flex justify-between gap-3"
        >
          <span className="text-muted">
            {strings.collections.bank}
            {total.receivingAccountName
              ? ` · ${total.receivingAccountName}`
              : ""}
          </span>
          <span className="font-semibold tabular-nums text-ink">
            {formatEtb(total.amount, locale)}
          </span>
        </div>
      ))}
      {totals.mobile.map((total) => (
        <div
          key={`mobile-${total.receivingAccountId ?? "none"}`}
          className="flex justify-between gap-3"
        >
          <span className="text-muted">
            {strings.collections.mobile}
            {total.receivingAccountName
              ? ` · ${total.receivingAccountName}`
              : ""}
          </span>
          <span className="font-semibold tabular-nums text-ink">
            {formatEtb(total.amount, locale)}
          </span>
        </div>
      ))}
      {totals.bank.length === 0 && totals.mobile.length === 0 ? (
        <p className="text-muted">{strings.collections.totalsEmpty}</p>
      ) : null}
    </div>
  );
}

function SubmissionCard({
  submission,
  canConfirm,
  confirming,
  onConfirm,
  strings,
  locale,
}: {
  submission: CollectionSubmission;
  canConfirm: boolean;
  confirming: boolean;
  onConfirm: (submission: CollectionSubmission) => void;
  strings: Strings;
  locale: Locale;
}) {
  const difference = differenceText(submission.difference, strings, locale);
  return (
    <article className="rounded-card border border-line bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-semibold text-ink">
            {fmt(strings.collections.submittedBy, {
              name:
                submission.userName ?? strings.collections.noCustomer,
            })}
          </p>
          <p className="mt-1 text-small text-muted">
            {formatAddisDateTime(submission.submittedAt, locale)}
          </p>
        </div>
        <StatusPill
          tone={submission.status === "Confirmed" ? "success" : "warning"}
        >
          {strings.collections.statuses[submission.status]}
        </StatusPill>
      </div>

      <div className="mt-3 grid gap-2 text-small sm:grid-cols-3">
        <div>
          <p className="text-muted">{strings.collections.expected}</p>
          <p className="font-semibold tabular-nums text-ink">
            {formatEtb(submission.expectedCash, locale)}
          </p>
        </div>
        <div>
          <p className="text-muted">{strings.collections.declared}</p>
          <p className="font-semibold tabular-nums text-ink">
            {formatEtb(submission.declaredCash, locale)}
          </p>
        </div>
        <div>
          <p className="text-muted">{strings.collections.difference}</p>
          <p
            className={`font-semibold ${
              submission.difference === 0
                ? "text-primary"
                : "text-warning-text"
            }`}
          >
            {difference}
          </p>
        </div>
      </div>

      {submission.confirmedByName && submission.confirmedAt ? (
        <p className="mt-2 text-small text-muted">
          {fmt(strings.collections.confirmedBy, {
            name: submission.confirmedByName,
          })}{" "}
          · {formatAddisDateTime(submission.confirmedAt, locale)}
        </p>
      ) : null}
      {submission.note ? (
        <p className="mt-2 whitespace-pre-wrap break-words text-small text-muted">
          {fmt(strings.collections.note, { note: submission.note })}
        </p>
      ) : null}
      {submission.changedAfterSubmission ? (
        <p className="mt-2 rounded-control bg-warning-bg p-2 text-small text-warning-text">
          {fmt(strings.collections.changedAfter, {
            amount: formatEtb(submission.voidedAfterSubmission, locale),
          })}
        </p>
      ) : null}

      <details className="mt-3 border-t border-row pt-3">
        <summary className="cursor-pointer text-small font-semibold text-primary">
          {fmt(strings.collections.lines, {
            count: submission.lines.length,
          })}
        </summary>
        <div className="mt-2">
          <CollectionLineTable
            lines={submission.lines}
            strings={strings}
            locale={locale}
          />
        </div>
      </details>

      {canConfirm && submission.status === "Submitted" ? (
        <button
          type="button"
          disabled={confirming}
          onClick={() => onConfirm(submission)}
          className="mt-3 min-h-touch rounded-control bg-primary px-4 text-small font-bold text-white disabled:opacity-60"
        >
          {confirming
            ? strings.collections.confirming
            : strings.collections.confirm}
        </button>
      ) : null}
    </article>
  );
}

export function CollectionsScreen({
  current,
  submissions,
  filters,
  rangeError,
  canConfirm,
}: CollectionsScreenProps) {
  const strings = useStrings();
  const { locale } = useI18n();
  const router = useRouter();
  const [declared, setDeclared] = useState("");
  const [note, setNote] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(createIdempotencyKey);
  const [person, setPerson] = useState("");
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  const people = useMemo(
    () => peopleFromSubmissions(submissions, strings, locale),
    [submissions, strings, locale],
  );
  const visible = filterSubmissionsByPerson(submissions, person);

  const declaredNumber = DECLARED.test(declared.trim())
    ? Number(declared.trim())
    : null;
  const difference =
    declaredNumber === null ? null : declaredNumber - current.expectedCash;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setSuccess(null);

    if (!declared.trim()) {
      setFormError(strings.collections.declaredRequired);
      return;
    }
    if (declaredNumber === null) {
      setFormError(strings.collections.declaredInvalid);
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/collections/submit", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          [IDEMPOTENCY_HEADER]: idempotencyKey,
        },
        body: JSON.stringify({
          declaredCash: declaredNumber,
          note: note.trim() || null,
        }),
      });

      if (response.status === 401) {
        router.push("/api/session/expired");
        return;
      }

      if (!response.ok) {
        const body = (await response
          .json()
          .catch(() => null)) as ApiErrorBody | null;
        setFormError(
          localizedErrorMessage(
            strings,
            typeof body?.code === "string" ? body.code : null,
            typeof body?.message === "string"
              ? body.message
              : strings.collections.submitError,
          ),
        );
        return;
      }

      setDeclared("");
      setNote("");
      setIdempotencyKey(createIdempotencyKey());
      setSuccess(strings.collections.submitted);
      router.refresh();
    } catch {
      setFormError(strings.errors.backendUnavailable);
    } finally {
      setSubmitting(false);
    }
  }

  async function confirm(submission: CollectionSubmission) {
    setConfirmingId(submission.id);
    setFormError(null);
    setSuccess(null);
    try {
      const response = await fetch(
        `/api/collections/${submission.id}/confirm`,
        { method: "POST" },
      );

      if (response.status === 401) {
        router.push("/api/session/expired");
        return;
      }

      if (!response.ok) {
        const body = (await response
          .json()
          .catch(() => null)) as ApiErrorBody | null;
        setFormError(
          localizedErrorMessage(
            strings,
            typeof body?.code === "string" ? body.code : null,
            typeof body?.message === "string"
              ? body.message
              : strings.collections.confirmError,
          ),
        );
        return;
      }

      setSuccess(strings.collections.confirmed);
      router.refresh();
    } catch {
      setFormError(strings.errors.backendUnavailable);
    } finally {
      setConfirmingId(null);
    }
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-small font-semibold text-primary">
            {strings.collections.eyebrow}
          </p>
          <h1 className="mt-1 text-page-title font-bold text-ink">
            {strings.collections.title}
          </h1>
          <p className="mt-2 max-w-prose text-muted">
            {strings.collections.subtitle}
          </p>
        </div>
        <Link
          href="/payments/new"
          className="inline-flex min-h-touch items-center rounded-control border border-primary/30 bg-primary-tint px-4 text-body font-bold text-primary"
        >
          {strings.collections.recordPayment}
        </Link>
      </header>

      {formError ? (
        <div
          className="rounded-card border border-danger/30 bg-danger-bg p-4 text-small text-danger"
          role="alert"
        >
          {formError}
        </div>
      ) : null}
      {success ? (
        <div
          className="rounded-card border border-primary/30 bg-primary-tint p-4 text-small text-primary"
          role="status"
        >
          {success}
        </div>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        <div className="space-y-4">
          <section className="rounded-card border border-line bg-card p-4 md:p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="text-body font-bold text-ink">
                  {strings.collections.currentTitle}
                </h2>
                <p className="mt-1 text-small text-muted">
                  {strings.collections.currentHint}
                </p>
              </div>
              <p className="text-small font-semibold text-muted">
                {fmt(strings.collections.itemCount, {
                  count: current.itemCount,
                })}
              </p>
            </div>

            {current.items.length === 0 ? (
              <div className="mt-4 rounded-control border border-line bg-page/60 p-4 text-small text-muted">
                <p className="font-semibold text-ink">
                  {strings.collections.emptyTitle}
                </p>
                <p className="mt-1">{strings.collections.emptyBody}</p>
              </div>
            ) : (
              <div className="mt-4">
                <CollectionLineTable
                  lines={current.items}
                  strings={strings}
                  locale={locale}
                />
              </div>
            )}
          </section>

          <section className="rounded-card border border-line bg-card p-4 md:p-5">
            <h2 className="text-body font-bold text-ink">
              {strings.collections.historyTitle}
            </h2>
            <p className="mt-1 text-small text-muted">
              {strings.collections.historyHint}
            </p>

            <form
              method="get"
              action="/collections"
              className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
            >
              <div>
                <label
                  htmlFor="collection-from"
                  className="block text-small font-semibold text-ink"
                >
                  {strings.collections.from}
                </label>
                <input
                  id="collection-from"
                  name="from"
                  type="date"
                  defaultValue={filters.from}
                  className="mt-1.5 h-12 w-full rounded-control border border-line bg-page px-3 text-body text-ink"
                />
              </div>
              <div>
                <label
                  htmlFor="collection-to"
                  className="block text-small font-semibold text-ink"
                >
                  {strings.collections.to}
                </label>
                <input
                  id="collection-to"
                  name="to"
                  type="date"
                  defaultValue={filters.to}
                  className="mt-1.5 h-12 w-full rounded-control border border-line bg-page px-3 text-body text-ink"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="submit"
                  className="min-h-touch rounded-control bg-primary px-4 text-body font-bold text-white"
                >
                  {strings.collections.apply}
                </button>
                <Link
                  href="/collections"
                  className="inline-flex min-h-touch items-center px-2 text-small font-semibold text-primary underline"
                >
                  {strings.collections.clear}
                </Link>
              </div>
            </form>

            {rangeError ? (
              <p className="mt-3 text-small text-danger" role="alert">
                {rangeError}
              </p>
            ) : null}

            {people.length > 0 ? (
              <div className="mt-3 max-w-xs">
                <label
                  htmlFor="collection-person"
                  className="block text-small font-semibold text-ink"
                >
                  {strings.collections.person}
                </label>
                <select
                  id="collection-person"
                  value={person}
                  onChange={(event) => setPerson(event.target.value)}
                  className="mt-1.5 h-12 w-full rounded-control border border-line bg-page px-3 text-body text-ink"
                >
                  <option value="">{strings.collections.allPeople}</option>
                  {people.map((item) => (
                    <option key={item.userId} value={item.userId}>
                      {item.userName}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            {rangeError ? null : visible.length === 0 ? (
              <p className="mt-4 rounded-control border border-line bg-page/60 p-4 text-small text-muted">
                {strings.collections.emptyHistory}
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                {visible.map((submission) => (
                  <SubmissionCard
                    key={submission.id}
                    submission={submission}
                    canConfirm={canConfirm}
                    confirming={confirmingId === submission.id}
                    onConfirm={(item) => void confirm(item)}
                    strings={strings}
                    locale={locale}
                  />
                ))}
              </div>
            )}
          </section>
        </div>

        <aside className="space-y-4 rounded-card border border-line bg-card p-4 md:p-5 lg:sticky lg:top-8">
          <div>
            <p className="text-small font-semibold text-muted">
              {strings.collections.expectedCash}
            </p>
            <p className="mt-1 text-stat font-bold tabular-nums text-ink">
              {formatEtb(current.expectedCash, locale)}
            </p>
            <p className="mt-1 text-small text-muted">
              {strings.collections.expectedCashHint}
            </p>
          </div>

          <div className="border-t border-row pt-3">
            <h2 className="text-small font-bold text-ink">
              {strings.collections.totalsTitle}
            </h2>
            <div className="mt-2">
              <Totals totals={current.totals} strings={strings} locale={locale} />
            </div>
          </div>

          <form
            onSubmit={submit}
            className="border-t border-row pt-3"
            noValidate
          >
            <h2 className="text-body font-bold text-ink">
              {strings.collections.submitTitle}
            </h2>
            <label
              htmlFor="collection-declared"
              className="mt-3 block text-small font-semibold text-ink"
            >
              {strings.collections.declaredCashLabel}
            </label>
            <input
              id="collection-declared"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder={strings.collections.declaredCashPlaceholder}
              className="mt-1.5 h-12 w-full rounded-control border border-line bg-page px-3 text-body tabular-nums text-ink"
              value={declared}
              onChange={(event) => setDeclared(event.target.value)}
            />
            {declaredNumber !== null && difference !== null ? (
              <div className="mt-2 rounded-control bg-page p-2 text-small">
                <p className="text-muted">
                  {strings.collections.differenceLabel}
                </p>
                <p
                  className={`mt-0.5 font-semibold ${
                    differenceTone(difference) === "success"
                      ? "text-primary"
                      : "text-warning-text"
                  }`}
                >
                  {differenceText(difference)}
                </p>
              </div>
            ) : null}
            <p className="mt-1 text-small text-muted">
              {strings.collections.differenceHint}
            </p>

            <label
              htmlFor="collection-note"
              className="mt-3 block text-small font-semibold text-ink"
            >
              {strings.collections.noteLabel}
            </label>
            <textarea
              id="collection-note"
              rows={3}
              maxLength={500}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder={strings.collections.notePlaceholder}
              className="mt-1.5 w-full rounded-control border border-line bg-page p-3 text-body text-ink"
            />

            <button
              type="submit"
              disabled={submitting || current.items.length === 0}
              aria-busy={submitting}
              className="mt-3 min-h-touch w-full rounded-control bg-primary px-4 text-body font-bold text-white disabled:opacity-60"
            >
              {submitting
                ? strings.collections.submitting
                : strings.collections.submit}
            </button>
          </form>
        </aside>
      </div>
    </div>
  );
}
