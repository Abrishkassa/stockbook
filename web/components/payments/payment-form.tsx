"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import type {
  CustomerSummary,
  PaymentCreateResponse,
  PaymentMethod,
  ReceivingAccount,
} from "@/lib/api/types";
import { createIdempotencyKey, IDEMPOTENCY_HEADER } from "@/lib/idempotency";
import { formatEtb } from "@/lib/money";
import {
  PAYMENT_METHODS,
  activeAccountsForMethod,
  paymentMethodLabel,
  receivingAccountLabel,
} from "@/lib/payment-methods";
import {
  emptyPaymentForm,
  validatePaymentValues,
  type PaymentFormValues,
} from "@/lib/payments";
import { strings } from "@/lib/strings";
import { SearchPicker, type SearchOption } from "@/components/sale/search-picker";
import { PageHeader } from "@/components/ui/page-header";

type PaymentFormProps = {
  customers: CustomerSummary[];
  accounts: ReceivingAccount[];
  initialCustomerId?: string;
  successHref: string;
  backHref: string;
};

type ApiErrorBody = { message?: unknown; field?: unknown };

type FieldErrors = Partial<Record<keyof PaymentFormValues, string>>;

export function PaymentForm({
  customers,
  accounts,
  initialCustomerId,
  successHref,
  backHref,
}: PaymentFormProps) {
  const router = useRouter();
  const seededCustomer = initialCustomerId
    ? customers.find((customer) => customer.id === initialCustomerId)
    : undefined;
  const [values, setValues] = useState<PaymentFormValues>(() => ({
    ...emptyPaymentForm(),
    customerId: seededCustomer?.id ?? "",
  }));
  const [customerQuery, setCustomerQuery] = useState(
    seededCustomer?.name ?? "",
  );
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(createIdempotencyKey);

  const selectedCustomer = customers.find(
    (customer) => customer.id === values.customerId,
  );
  const methodAccounts = activeAccountsForMethod(accounts, values.method);
  const needsAccount =
    values.method === "BankTransfer" || values.method === "MobileMoney";
  const selectedAccount = methodAccounts.find(
    (account) => account.id === values.receivingAccountId,
  );

  const customerOptions: SearchOption[] = customers.map((customer) => ({
    id: customer.id,
    label: customer.name,
    meta: [customer.phone, strings.sale.customerOwes(formatEtb(customer.balanceOwed))]
      .filter(Boolean)
      .join(" · "),
  }));

  function update<K extends keyof PaymentFormValues>(
    key: K,
    value: PaymentFormValues[K],
  ) {
    setValues((current) => ({ ...current, [key]: value }));
    setFieldErrors((current) => {
      if (!current[key]) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  function chooseMethod(method: PaymentMethod) {
    setValues((current) => ({
      ...current,
      method,
      receivingAccountId: "",
    }));
    setFieldErrors((current) => {
      const next = { ...current };
      delete next.method;
      delete next.receivingAccountId;
      delete next.reference;
      return next;
    });
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const parsed = validatePaymentValues(values, customers, accounts);
    if (!parsed.ok) {
      const next: FieldErrors = {};
      for (const issue of parsed.issues) {
        if (issue.path === "form") setFormError(issue.message);
        else next[issue.path] = issue.message;
      }
      setFieldErrors(next);
      return;
    }

    setSaving(true);
    try {
      const response = await fetch("/api/payments", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          [IDEMPOTENCY_HEADER]: idempotencyKey,
        },
        body: JSON.stringify(parsed.data),
      });

      if (response.status === 401) {
        router.push("/api/session/expired");
        return;
      }

      const body = (await response
        .json()
        .catch(() => null)) as (PaymentCreateResponse & ApiErrorBody) | null;

      if (!response.ok) {
        const message =
          typeof body?.message === "string"
            ? body.message
            : strings.payments.newPayment.saveError;
        const field = typeof body?.field === "string" ? body.field : null;
        if (
          field === "customerId" ||
          field === "amount" ||
          field === "method" ||
          field === "receivingAccountId" ||
          field === "reference"
        ) {
          setFieldErrors({ [field]: message });
        } else {
          setFormError(message);
        }
        return;
      }

      setIdempotencyKey(createIdempotencyKey());
      router.push(successHref);
      router.refresh();
    } catch {
      setFormError(strings.errors.backendUnavailable);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3">
      <PageHeader
        title={strings.payments.newPayment.title}
        hint={strings.payments.newPayment.subtitle}
      />

      <form
        onSubmit={onSubmit}
        noValidate
        className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start"
      >
        <section className="rounded-card border border-line bg-card p-3">
          <div className="space-y-3">
            <div>
              {customers.length === 0 ? (
                <div className="rounded-control border border-warning-text/30 bg-warning-bg p-3 text-small text-warning-text">
                  {strings.payments.newPayment.noCustomers}
                </div>
              ) : (
                <SearchPicker
                  inputId="payment-customer"
                  label={strings.payments.newPayment.customerLabel}
                  placeholder={strings.payments.newPayment.customerPlaceholder}
                  query={customerQuery}
                  onQueryChange={(value) => {
                    setCustomerQuery(value);
                    if (value !== selectedCustomer?.name) {
                      update("customerId", "");
                    }
                  }}
                  options={customerOptions}
                  selectedId={values.customerId}
                  onSelect={(option) => {
                    update("customerId", option.id);
                    setCustomerQuery(option.label);
                  }}
                  emptyText={strings.payments.newPayment.customerEmpty}
                  error={fieldErrors.customerId}
                  compact
                />
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="payment-amount"
                  className="block text-small font-bold text-muted"
                >
                  {strings.payments.newPayment.amountLabel}
                </label>
                <input
                  id="payment-amount"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder={strings.payments.newPayment.amountPlaceholder}
                  className="mt-1.5 min-h-control w-full rounded-control border border-line bg-page px-2.5 text-body tabular-nums text-ink"
                  aria-invalid={fieldErrors.amount ? "true" : "false"}
                  value={values.amount}
                  onChange={(event) => update("amount", event.target.value)}
                />
                {fieldErrors.amount ? (
                  <p className="mt-1.5 text-small text-danger">
                    {fieldErrors.amount}
                  </p>
                ) : null}
              </div>

              <div>
                <label
                  htmlFor="payment-method"
                  className="block text-small font-bold text-muted"
                >
                  {strings.payments.newPayment.methodLabel}
                </label>
                <select
                  id="payment-method"
                  className="mt-1.5 min-h-control w-full rounded-control border border-line bg-page px-2.5 text-body text-ink"
                  value={values.method}
                  onChange={(event) =>
                    chooseMethod(event.target.value as PaymentMethod)
                  }
                >
                  {PAYMENT_METHODS.map((method) => (
                    <option key={method} value={method}>
                      {paymentMethodLabel(method)}
                    </option>
                  ))}
                </select>
                {fieldErrors.method ? (
                  <p className="mt-1.5 text-small text-danger">
                    {fieldErrors.method}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {needsAccount ? (
                <div>
                  <label
                    htmlFor="payment-account"
                    className="block text-small font-bold text-muted"
                  >
                    {strings.payments.newPayment.accountLabel}
                  </label>
                  <select
                    id="payment-account"
                    className="mt-1.5 min-h-control w-full rounded-control border border-line bg-page px-2.5 text-body text-ink"
                    aria-invalid={
                      fieldErrors.receivingAccountId ? "true" : "false"
                    }
                    value={values.receivingAccountId}
                    onChange={(event) =>
                      update("receivingAccountId", event.target.value)
                    }
                  >
                    <option value="">
                      {strings.payments.newPayment.accountPlaceholder}
                    </option>
                    {methodAccounts.map((account) => (
                      <option key={account.id} value={account.id}>
                        {receivingAccountLabel(account)}
                      </option>
                    ))}
                  </select>
                  {fieldErrors.receivingAccountId ? (
                    <p className="mt-1.5 text-small text-danger">
                      {fieldErrors.receivingAccountId}
                    </p>
                  ) : null}
                  {methodAccounts.length === 0 ? (
                    <p className="mt-1.5 text-small font-semibold text-warning-text">
                      {strings.payments.newPayment.noAccounts(
                        paymentMethodLabel(values.method),
                      )}
                    </p>
                  ) : null}
                  {selectedAccount?.holderName ? (
                    <p className="mt-1.5 text-small text-muted">
                      {selectedAccount.holderName}
                    </p>
                  ) : null}
                </div>
              ) : null}

              <div className={needsAccount ? "" : "sm:col-span-2"}>
                <label
                  htmlFor="payment-reference"
                  className="block text-small font-bold text-muted"
                >
                  {strings.payments.newPayment.referenceLabel}
                </label>
                <input
                  id="payment-reference"
                  type="text"
                  autoComplete="off"
                  maxLength={100}
                  placeholder={strings.payments.newPayment.referencePlaceholder}
                  className="mt-1.5 min-h-control w-full rounded-control border border-line bg-page px-2.5 text-body text-ink"
                  aria-invalid={fieldErrors.reference ? "true" : "false"}
                  value={values.reference}
                  onChange={(event) => update("reference", event.target.value)}
                />
                {fieldErrors.reference ? (
                  <p className="mt-1.5 text-small text-danger">
                    {fieldErrors.reference}
                  </p>
                ) : (
                  <p className="mt-1.5 text-small text-muted">
                    {strings.payments.newPayment.referenceHint}
                  </p>
                )}
              </div>
            </div>
          </div>
        </section>

        <aside className="space-y-2 rounded-card border border-line bg-card p-3 lg:sticky lg:top-4">
          {selectedCustomer ? (
            <div>
              <p className="text-small font-semibold text-muted">
                {strings.payments.columns.customer}
              </p>
              <p className="mt-1 font-semibold text-ink">
                {selectedCustomer.name}
              </p>
              <p className="mt-1 text-small text-muted">
                {strings.sale.customerOwes(
                  formatEtb(selectedCustomer.balanceOwed),
                )}
              </p>
            </div>
          ) : null}

          <div>
            <p className="text-small font-semibold text-muted">
              {strings.payments.newPayment.methodLabel}
            </p>
            <p className="mt-1 font-semibold text-ink">
              {paymentMethodLabel(values.method)}
            </p>
            {selectedAccount ? (
              <p className="mt-1 text-small text-muted">
                {receivingAccountLabel(selectedAccount)}
              </p>
            ) : null}
          </div>

          {formError ? (
            <p className="text-small text-danger" role="alert">
              {formError}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={saving || customers.length === 0}
            aria-busy={saving}
            className="min-h-save w-full rounded-control bg-primary px-4 text-small font-bold text-white disabled:opacity-60"
          >
            {saving
              ? strings.payments.newPayment.saving
              : strings.payments.newPayment.save}
          </button>

          <Link
            href={backHref}
            className="flex min-h-control items-center justify-center text-center text-small font-semibold text-primary"
          >
            {strings.payments.newPayment.back}
          </Link>
        </aside>
      </form>
    </div>
  );
}
