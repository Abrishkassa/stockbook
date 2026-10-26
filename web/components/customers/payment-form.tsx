"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import type { PaymentMethod, PaymentResponse } from "@/lib/api/types";
import { expireSession } from "@/lib/client/session";
import {
  PAYMENT_METHODS,
  exceedsBalance,
  parseEtb,
  paymentErrorMessage,
  paymentMethodLabel,
} from "@/lib/customers";
import {
  createIdempotencyKey,
  ensureIdempotencyKey,
  isIdempotencyConflict,
  rotateIdempotencyKey,
  type IdempotencyKeyStore,
} from "@/lib/idempotency";
import { formatEtb } from "@/lib/money";
import { strings } from "@/lib/strings";

type FormValues = {
  amount: string;
  method: PaymentMethod;
  reference: string;
};

type ErrorBody = {
  code?: unknown;
  message?: unknown;
  field?: unknown;
};

type PaymentFormProps = {
  customerId: string;
  customerName: string;
  /** Balance owed from the ledger response; the server is the source of truth. */
  balance: number;
};

export function PaymentForm({
  customerId,
  customerName,
  balance,
}: PaymentFormProps) {
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);

  /**
   * One key per open form. useState's initializer runs once, so retries keep the key and
   * a successful save rotates it. The server-side replay cache is what makes the retry safe.
   */
  const [keyStore] = useState<IdempotencyKeyStore>(() => ({
    current: createIdempotencyKey(),
  }));

  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isSubmitting },
    setError,
    clearErrors,
  } = useForm<FormValues>({
    defaultValues: { amount: "", method: "Cash", reference: "" },
  });

  // useWatch, not watch(): React Compiler can memoize this call safely.
  const amountInput = useWatch({ control, name: "amount" });
  const method = useWatch({ control, name: "method" });
  const parsedAmount = parseEtb(amountInput);
  const overBalance =
    parsedAmount.ok && exceedsBalance(parsedAmount.parsed.cents, balance);

  const summary = parsedAmount.ok
    ? strings.customers.payment.summary(
        parsedAmount.parsed.display,
        paymentMethodLabel(method),
        customerName,
      )
    : strings.customers.payment.summaryPending;

  const onSubmit = handleSubmit(async (values) => {
    clearErrors();
    setFormError(null);

    const parsed = parseEtb(values.amount);
    if (!parsed.ok) {
      setError("amount", { message: parsed.message });
      return;
    }

    const reference = values.reference.trim();
    if (reference.length > 100) {
      setError("reference", {
        message: strings.customers.payment.referenceTooLong,
      });
      return;
    }

    // Reuses the key created when the form opened, including after a failed attempt.
    const idempotencyKey = ensureIdempotencyKey(keyStore);

    try {
      const response = await fetch("/api/payments", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({
          customerId,
          amount: parsed.parsed.amount,
          method: values.method,
          reference: reference.length > 0 ? reference : null,
        }),
      });

      if (response.status === 401) {
        expireSession();
        return;
      }

      const body = (await response
        .json()
        .catch(() => null)) as (ErrorBody & Partial<PaymentResponse>) | null;

      if (!response.ok) {
        const code = typeof body?.code === "string" ? body.code : null;
        const message =
          typeof body?.message === "string"
            ? body.message
            : strings.errors.requestFailed;

        // Never auto-retry and never swap the key here: a second request could create a
        // second payment if the first one actually succeeded.
        if (isIdempotencyConflict({ code })) {
          setFormError(paymentErrorMessage(code, message));
          return;
        }

        if (body?.field === "amount" || body?.field === "reference") {
          setError(body.field, { message });
        } else {
          setFormError(message);
        }
        return;
      }

      if (typeof body?.id !== "string") {
        setFormError(strings.errors.requestFailed);
        return;
      }

      rotateIdempotencyKey(keyStore);
      router.push(
        `/customers/${customerId}?saved=${encodeURIComponent(body.id)}`,
      );
      router.refresh();
    } catch {
      // Keep everything the user typed; the same key is reused on the next attempt.
      setFormError(strings.errors.backendUnavailable);
    }
  });

  return (
    <div className="space-y-6">
      <header>
        <Link
          href={`/customers/${customerId}`}
          className="text-small font-semibold text-primary underline underline-offset-4"
        >
          {strings.customers.payment.back}
        </Link>
        <h1 className="mt-2 text-page-title font-bold text-ink">
          {strings.customers.payment.title}
        </h1>
        <p className="mt-1 text-muted">
          {strings.customers.payment.currentlyOwed(formatEtb(balance))}
        </p>
        <p className="mt-0.5 text-body font-semibold text-ink">
          {customerName}
        </p>
      </header>

      <form
        className="max-w-xl space-y-5 rounded-card border border-line bg-card p-5 md:p-6"
        onSubmit={onSubmit}
        noValidate
      >
        <div>
          <label
            htmlFor="payment-amount"
            className="block text-small font-semibold text-ink"
          >
            {strings.customers.payment.amount}
          </label>
          <input
            id="payment-amount"
            type="text"
            inputMode="decimal"
            placeholder="0.00"
            className="mt-2 h-12 w-full rounded-control border border-line bg-card px-3 text-body text-ink tabular-nums"
            aria-invalid={errors.amount ? "true" : "false"}
            aria-describedby={
              errors.amount
                ? "payment-amount-error"
                : "payment-amount-hint"
            }
            {...register("amount")}
          />
          {errors.amount?.message ? (
            <p
              id="payment-amount-error"
              className="mt-2 text-small text-danger"
            >
              {errors.amount.message}
            </p>
          ) : (
            <p id="payment-amount-hint" className="mt-2 text-small text-muted">
              {strings.customers.payment.amountHint}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="payment-method"
            className="block text-small font-semibold text-ink"
          >
            {strings.customers.payment.method}
          </label>
          <select
            id="payment-method"
            className="mt-2 h-12 w-full rounded-control border border-line bg-card px-3 text-body text-ink"
            {...register("method")}
          >
            {PAYMENT_METHODS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="payment-reference"
            className="block text-small font-semibold text-ink"
          >
            {strings.customers.payment.reference}
          </label>
          <input
            id="payment-reference"
            className="mt-2 h-12 w-full rounded-control border border-line bg-card px-3 text-body text-ink"
            aria-invalid={errors.reference ? "true" : "false"}
            aria-describedby={
              errors.reference
                ? "payment-reference-error"
                : "payment-reference-hint"
            }
            {...register("reference")}
          />
          {errors.reference?.message ? (
            <p
              id="payment-reference-error"
              className="mt-2 text-small text-danger"
            >
              {errors.reference.message}
            </p>
          ) : (
            <p
              id="payment-reference-hint"
              className="mt-2 text-small text-muted"
            >
              {strings.customers.payment.referenceHint}
            </p>
          )}
        </div>

        <p
          className="rounded-control border border-line bg-page px-3 py-3 text-body font-semibold text-ink"
          aria-live="polite"
        >
          {summary}
        </p>

        {overBalance ? (
          <p className="text-small font-semibold text-warning-text">
            {strings.customers.payment.overBalance}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={isSubmitting}
          aria-busy={isSubmitting}
          className="h-12 w-full rounded-control bg-primary px-4 text-body font-bold text-white disabled:opacity-60 md:w-auto"
        >
          {isSubmitting
            ? strings.customers.payment.saving
            : strings.customers.payment.save}
        </button>

        {formError ? (
          <p className="text-small text-danger" role="alert">
            {formError}
          </p>
        ) : null}
      </form>
    </div>
  );
}
