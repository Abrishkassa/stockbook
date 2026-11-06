"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { StatusPill } from "@/components/status-pill";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { Field } from "@/components/ui/field";
import { FilterStrip } from "@/components/ui/filter-strip";
import { PageHeader } from "@/components/ui/page-header";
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
import { strings } from "@/lib/strings";

type CollectionsScreenProps = {
  current: CollectionCurrent;
  submissions: CollectionSubmission[];
  filters: CollectionFilters;
  rangeError: string | null;
  canConfirm: boolean;
};

type ApiErrorBody = { message?: unknown };

const DECLARED = /^\d+(\.\d{1,2})?$/;

const lineColumns: DataTableColumn<CollectionLine>[] = [
  {
    key: "time",
    header: strings.collections.columns.time,
    cell: (line) => (
      <span
        className="block truncate text-small text-muted"
        title={formatAddisDateTime(line.occurredAt)}
      >
        {formatAddisDateTime(line.occurredAt)}
      </span>
    ),
    title: (line) => formatAddisDateTime(line.occurredAt),
    width: "8rem",
  },
  {
    key: "item",
    header: strings.collections.columns.item,
    cell: (line) => (
      <span className="block truncate">
        <span className="font-semibold text-ink">
          {strings.collections.kinds[line.kind]}
          {line.number ? ` · ${line.number}` : ""}
        </span>
        <span className="text-muted">
          {" "}
          · {line.customerName ?? strings.collections.noCustomer}
        </span>
      </span>
    ),
    title: (line) =>
      `${strings.collections.kinds[line.kind]}${
        line.number ? ` · ${line.number}` : ""
      } · ${line.customerName ?? strings.collections.noCustomer}`,
  },
  {
    key: "method",
    header: strings.collections.columns.method,
    cell: (line) => (
      <span className="block truncate">
        <span className="text-ink">{paymentMethodLabel(line.method)}</span>
        {line.receivingAccountName ? (
          <span className="text-muted"> · {line.receivingAccountName}</span>
        ) : null}
      </span>
    ),
    width: "9rem",
  },
  {
    key: "reference",
    header: strings.collections.columns.reference,
    cell: (line) => (
      <span className="block truncate text-small text-muted">
        {line.reference ?? strings.collections.noReference}
      </span>
    ),
    width: "8rem",
  },
  {
    key: "amount",
    header: strings.collections.columns.amount,
    numeric: true,
    cell: (line) => (
      <span className="font-semibold tabular-nums text-ink">
        {formatEtb(line.amount)}
      </span>
    ),
    width: "7rem",
  },
];

function CollectionLineTable({
  lines,
  paginated = true,
}: {
  lines: CollectionLine[];
  paginated?: boolean;
}) {
  return (
    <DataTable
      label={strings.collections.currentTitle}
      columns={lineColumns}
      rows={lines}
      rowKey={(line) => `${line.kind}-${line.id}`}
      desktopFixed
      desktopMinWidthClass="min-w-[36rem]"
      paginated={paginated}
      bare
      mobileRow={(line) => (
        <div className="space-y-1 px-3 py-2">
          <div className="flex items-start justify-between gap-2">
            <p className="truncate text-small font-semibold text-ink">
              {strings.collections.kinds[line.kind]}
              {line.number ? ` · ${line.number}` : ""}
            </p>
            <p className="shrink-0 text-small font-bold tabular-nums text-ink">
              {formatEtb(line.amount)}
            </p>
          </div>
          <p className="truncate text-small text-muted">
            {formatAddisDateTime(line.occurredAt)} ·{" "}
            {paymentMethodLabel(line.method)}
            {line.receivingAccountName
              ? ` · ${line.receivingAccountName}`
              : ""}
          </p>
          <p className="truncate text-small text-muted">
            {line.customerName ?? strings.collections.noCustomer} ·{" "}
            {line.reference ?? strings.collections.noReference}
          </p>
        </div>
      )}
    />
  );
}

function Totals({ totals }: { totals: CollectionTotals }) {
  return (
    <div className="space-y-1 text-small">
      <div className="flex justify-between gap-3">
        <span className="text-muted">{strings.collections.cash}</span>
        <span className="font-semibold tabular-nums text-ink">
          {formatEtb(totals.cash)}
        </span>
      </div>
      {totals.bank.map((total) => (
        <div
          key={`bank-${total.receivingAccountId ?? "none"}`}
          className="flex justify-between gap-3"
        >
          <span className="truncate text-muted">
            {strings.collections.bank}
            {total.receivingAccountName
              ? ` · ${total.receivingAccountName}`
              : ""}
          </span>
          <span className="shrink-0 font-semibold tabular-nums text-ink">
            {formatEtb(total.amount)}
          </span>
        </div>
      ))}
      {totals.mobile.map((total) => (
        <div
          key={`mobile-${total.receivingAccountId ?? "none"}`}
          className="flex justify-between gap-3"
        >
          <span className="truncate text-muted">
            {strings.collections.mobile}
            {total.receivingAccountName
              ? ` · ${total.receivingAccountName}`
              : ""}
          </span>
          <span className="shrink-0 font-semibold tabular-nums text-ink">
            {formatEtb(total.amount)}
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
}: {
  submission: CollectionSubmission;
  canConfirm: boolean;
  confirming: boolean;
  onConfirm: (submission: CollectionSubmission) => void;
}) {
  const difference = differenceText(submission.difference);
  return (
    <article className="rounded-card border border-line bg-card p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-semibold text-ink">
            {strings.collections.submittedBy(
              submission.userName ?? strings.collections.noCustomer,
            )}
          </p>
          <p className="text-small text-muted">
            {formatAddisDateTime(submission.submittedAt)}
          </p>
        </div>
        <StatusPill
          tone={submission.status === "Confirmed" ? "success" : "warning"}
        >
          {strings.collections.statuses[submission.status]}
        </StatusPill>
      </div>

      <div className="mt-2 grid grid-cols-3 gap-2 text-small">
        <div className="min-w-0">
          <p className="truncate text-muted">{strings.collections.expected}</p>
          <p className="truncate font-semibold tabular-nums text-ink">
            {formatEtb(submission.expectedCash)}
          </p>
        </div>
        <div className="min-w-0">
          <p className="truncate text-muted">{strings.collections.declared}</p>
          <p className="truncate font-semibold tabular-nums text-ink">
            {formatEtb(submission.declaredCash)}
          </p>
        </div>
        <div className="min-w-0">
          <p className="truncate text-muted">
            {strings.collections.difference}
          </p>
          <p
            className={`truncate font-semibold ${
              differenceTone(submission.difference) === "success"
                ? "text-primary"
                : "text-warning-text"
            }`}
          >
            {difference}
          </p>
        </div>
      </div>

      {submission.confirmedByName && submission.confirmedAt ? (
        <p className="mt-2 truncate text-small text-muted">
          {strings.collections.confirmedBy(submission.confirmedByName)} ·{" "}
          {formatAddisDateTime(submission.confirmedAt)}
        </p>
      ) : null}
      {submission.note ? (
        <p className="mt-2 whitespace-pre-wrap break-words text-small text-muted">
          {strings.collections.note(submission.note)}
        </p>
      ) : null}
      {submission.changedAfterSubmission ? (
        <p className="mt-2 rounded-control bg-warning-bg p-2 text-small text-warning-text">
          {strings.collections.changedAfter(
            formatEtb(submission.voidedAfterSubmission),
          )}
        </p>
      ) : null}

      <details className="mt-2 border-t border-row pt-2">
        <summary className="cursor-pointer text-small font-semibold text-primary">
          {strings.collections.lines(submission.lines.length)}
        </summary>
        <div className="mt-1 overflow-hidden rounded-control border border-row">
          <CollectionLineTable
            lines={submission.lines}
            paginated={false}
          />
        </div>
      </details>

      {canConfirm && submission.status === "Submitted" ? (
        <button
          type="button"
          disabled={confirming}
          onClick={() => onConfirm(submission)}
          className="mt-2 min-h-save rounded-control bg-primary px-3 text-small font-bold text-white disabled:opacity-60"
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
    () => peopleFromSubmissions(submissions),
    [submissions],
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
          typeof body?.message === "string"
            ? body.message
            : strings.collections.submitError,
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
          typeof body?.message === "string"
            ? body.message
            : strings.collections.confirmError,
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
    <div className="space-y-3">
      <PageHeader
        title={strings.collections.title}
        hint={strings.collections.subtitle}
        actions={
          <Link
            href="/payments/new"
            className="inline-flex min-h-control items-center rounded-control border border-primary/30 bg-primary-tint px-3 text-small font-bold text-primary"
          >
            {strings.collections.recordPayment}
          </Link>
        }
      />

      {formError ? (
        <div
          className="rounded-card border border-danger/30 bg-danger-tint p-3 text-small text-danger"
          role="alert"
        >
          {formError}
        </div>
      ) : null}
      {success ? (
        <div
          className="rounded-card border border-primary/30 bg-primary-tint p-3 text-small text-primary"
          role="status"
        >
          {success}
        </div>
      ) : null}

      <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_20rem] xl:items-start">
        <div className="space-y-3">
          <section className="rounded-card border border-line bg-card p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-card-title font-bold text-ink">
                  {strings.collections.currentTitle}
                </h2>
                <p className="truncate text-small text-muted">
                  {strings.collections.currentHint}
                </p>
              </div>
              <p className="shrink-0 text-small font-semibold text-muted">
                {strings.collections.itemCount(current.itemCount)}
              </p>
            </div>

            {current.items.length === 0 ? (
              <div className="mt-2 rounded-control border border-line bg-page/60 p-3 text-small text-muted">
                <p className="font-semibold text-ink">
                  {strings.collections.emptyTitle}
                </p>
                <p className="mt-0.5">{strings.collections.emptyBody}</p>
              </div>
            ) : (
              <div className="mt-2 overflow-hidden rounded-control border border-row">
                <CollectionLineTable lines={current.items} />
              </div>
            )}
          </section>

          <section className="rounded-card border border-line bg-card p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-card-title font-bold text-ink">
                  {strings.collections.historyTitle}
                </h2>
                <p className="truncate text-small text-muted">
                  {strings.collections.historyHint}
                </p>
              </div>
              {people.length > 0 ? (
                <div className="w-44 max-w-full shrink-0">
                  <label
                    htmlFor="collection-person"
                    className="sr-only"
                  >
                    {strings.collections.person}
                  </label>
                  <select
                    id="collection-person"
                    value={person}
                    onChange={(event) => setPerson(event.target.value)}
                    className="min-h-control w-full rounded-rail border border-field bg-card px-2.5 text-body text-ink xl:text-small"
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
            </div>

            <FilterStrip
              action="/collections"
              submitLabel={strings.collections.apply}
              error={rangeError}
              className="mt-2"
              bare
              secondaryAction={
                <Link
                  href="/collections"
                  className="inline-flex min-h-touch items-center text-small font-semibold text-primary underline xl:min-h-save"
                >
                  {strings.collections.clear}
                </Link>
              }
            >
              <Field label={strings.collections.from} htmlFor="collection-from">
                <input
                  id="collection-from"
                  name="from"
                  type="date"
                  defaultValue={filters.from}
                  className="min-h-control w-full rounded-rail border border-field bg-card px-2.5 text-body text-ink xl:text-small"
                />
              </Field>
              <Field label={strings.collections.to} htmlFor="collection-to">
                <input
                  id="collection-to"
                  name="to"
                  type="date"
                  defaultValue={filters.to}
                  className="min-h-control w-full rounded-rail border border-field bg-card px-2.5 text-body text-ink xl:text-small"
                />
              </Field>
            </FilterStrip>

            {rangeError ? null : visible.length === 0 ? (
              <p className="mt-2 rounded-control border border-line bg-page/60 p-3 text-small text-muted">
                {strings.collections.emptyHistory}
              </p>
            ) : (
              <div className="mt-3 space-y-2">
                {visible.map((submission) => (
                  <SubmissionCard
                    key={submission.id}
                    submission={submission}
                    canConfirm={canConfirm}
                    confirming={confirmingId === submission.id}
                    onConfirm={(item) => void confirm(item)}
                  />
                ))}
              </div>
            )}
          </section>
        </div>

        <aside className="space-y-2 rounded-card border border-line bg-card p-3 xl:sticky xl:top-4">
          <div>
            <p className="text-small font-semibold text-muted">
              {strings.collections.expectedCash}
            </p>
            <p className="mt-0.5 text-stat font-bold tabular-nums text-ink">
              {formatEtb(current.expectedCash)}
            </p>
            <p className="mt-1 text-small text-muted">
              {strings.collections.expectedCashHint}
            </p>
          </div>

          <div className="border-t border-row pt-2">
            <h2 className="text-small font-bold text-ink">
              {strings.collections.totalsTitle}
            </h2>
            <div className="mt-1">
              <Totals totals={current.totals} />
            </div>
          </div>

          <form
            onSubmit={submit}
            className="border-t border-row pt-2"
            noValidate
          >
            <h2 className="text-card-title font-bold text-ink">
              {strings.collections.submitTitle}
            </h2>
            <div className="mt-2 xl:flex xl:items-center xl:gap-2">
              <label
                htmlFor="collection-declared"
                className="block text-small font-bold text-muted xl:shrink-0"
              >
                {strings.collections.declaredCashLabel}
              </label>
              <input
                id="collection-declared"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                placeholder={strings.collections.declaredCashPlaceholder}
                className="mt-1 min-h-control w-full rounded-control border border-line bg-page px-2.5 text-body tabular-nums text-ink xl:mt-0 xl:min-w-0 xl:flex-1 xl:text-small"
                value={declared}
                onChange={(event) => setDeclared(event.target.value)}
              />
            </div>
            <p className="mt-1 text-small text-muted">
              {strings.collections.differenceHint}
            </p>
            {declaredNumber !== null && difference !== null ? (
              <div className="mt-1.5 flex items-center justify-between gap-2 rounded-control bg-page px-2 py-1 text-small">
                <span className="text-muted">
                  {strings.collections.differenceLabel}
                </span>
                <span
                  className={`font-semibold ${
                    differenceTone(difference) === "success"
                      ? "text-primary"
                      : "text-warning-text"
                  }`}
                >
                  {differenceText(difference)}
                </span>
              </div>
            ) : null}

            <label
              htmlFor="collection-note"
              className="mt-2 block text-small font-bold text-muted"
            >
              {strings.collections.noteLabel}
            </label>
            <textarea
              id="collection-note"
              rows={1}
              maxLength={500}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder={strings.collections.notePlaceholder}
              className="mt-1 min-h-control w-full rounded-control border border-line bg-page px-2.5 py-1 text-body text-ink xl:text-small"
            />

            <button
              type="submit"
              disabled={submitting || current.items.length === 0}
              aria-busy={submitting}
              className="mt-1.5 min-h-save w-full rounded-control bg-primary px-3 text-small font-bold text-white disabled:opacity-60"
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
