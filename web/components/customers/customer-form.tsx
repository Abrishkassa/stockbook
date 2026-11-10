"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Field, fieldInputClass } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import type { CustomerBasic } from "@/lib/api/types";
import {
  emptyCustomerForm,
  validateCustomerValues,
  type CustomerFormValues,
} from "@/lib/customers";
import { strings } from "@/lib/strings";

type CustomerFormProps = {
  canSetCreditLimit: boolean;
};

type ApiErrorBody = {
  message?: unknown;
  field?: unknown;
};

type FieldErrors = Partial<Record<keyof CustomerFormValues, string>>;

export function CustomerForm({ canSetCreditLimit }: CustomerFormProps) {
  const router = useRouter();
  const [values, setValues] = useState<CustomerFormValues>(emptyCustomerForm);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function update<K extends keyof CustomerFormValues>(
    key: K,
    value: CustomerFormValues[K],
  ) {
    setValues((current) => ({ ...current, [key]: value }));
    setFieldErrors((current) => {
      if (!current[key]) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const parsed = validateCustomerValues(values, canSetCreditLimit);
    if (!parsed.ok) {
      const next: FieldErrors = {};
      for (const issue of parsed.issues) next[issue.path] = issue.message;
      setFieldErrors(next);
      return;
    }

    setSaving(true);
    try {
      const response = await fetch("/api/customers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });

      if (response.status === 401) {
        router.push("/api/session/expired");
        return;
      }

      const body = (await response
        .json()
        .catch(() => null)) as (CustomerBasic & ApiErrorBody) | null;

      if (!response.ok) {
        const message =
          typeof body?.message === "string"
            ? body.message
            : strings.customers.newCustomer.saveError;
        const field = typeof body?.field === "string" ? body.field : null;

        if (
          field === "name" ||
          field === "phone" ||
          (field === "creditLimit" && canSetCreditLimit)
        ) {
          setFieldErrors({ [field]: message });
        } else {
          setFormError(message);
        }
        return;
      }

      if (!body || typeof body.id !== "string") {
        setFormError(strings.errors.requestFailed);
        return;
      }

      router.push("/customers");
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
        title={strings.customers.newCustomer.title}
        hint={strings.customers.newCustomer.subtitle}
        actions={
          <Link
            href="/customers"
            className="inline-flex min-h-control items-center rounded-control border border-line px-3 text-small font-semibold text-muted"
          >
            {strings.customers.newCustomer.back}
          </Link>
        }
      />

      {formError ? (
        <div
          role="alert"
          className="rounded-card border border-danger/30 bg-danger-tint p-3 text-small text-danger"
        >
          {formError}
        </div>
      ) : null}

      <form
        onSubmit={onSubmit}
        noValidate
        className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start"
      >
        <section className="rounded-card border border-line bg-card p-3">
          <h2 className="text-card-title font-bold text-ink">
            {strings.customers.newCustomer.title}
          </h2>
          <p className="mt-1 max-w-prose text-small text-muted">
            {strings.customers.newCustomer.subtitle}
          </p>

          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field
              className="sm:col-span-2"
              label={strings.customers.newCustomer.nameLabel}
              htmlFor="customer-name"
              error={fieldErrors.name}
            >
              <input
                id="customer-name"
                type="text"
                autoComplete="off"
                maxLength={200}
                placeholder={strings.customers.newCustomer.namePlaceholder}
                className={fieldInputClass}
                aria-invalid={fieldErrors.name ? "true" : "false"}
                value={values.name}
                onChange={(event) => update("name", event.target.value)}
              />
            </Field>

            <Field
              label={strings.customers.newCustomer.phoneLabel}
              htmlFor="customer-phone"
              error={fieldErrors.phone}
              hint={strings.customers.newCustomer.phoneHint}
            >
              <input
                id="customer-phone"
                type="tel"
                autoComplete="off"
                maxLength={50}
                placeholder={strings.customers.newCustomer.phonePlaceholder}
                className={fieldInputClass}
                aria-invalid={fieldErrors.phone ? "true" : "false"}
                value={values.phone}
                onChange={(event) => update("phone", event.target.value)}
              />
            </Field>

            {canSetCreditLimit ? (
              <Field
                label={strings.customers.newCustomer.creditLimitLabel}
                htmlFor="customer-credit-limit"
                error={fieldErrors.creditLimit}
                hint={strings.customers.newCustomer.creditLimitHint}
              >
                <input
                  id="customer-credit-limit"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder={
                    strings.customers.newCustomer.creditLimitPlaceholder
                  }
                  className={`${fieldInputClass} tabular-nums`}
                  aria-invalid={fieldErrors.creditLimit ? "true" : "false"}
                  value={values.creditLimit}
                  onChange={(event) =>
                    update("creditLimit", event.target.value)
                  }
                />
              </Field>
            ) : (
              <p className="self-end pb-1 text-small text-muted">
                {strings.customers.newCustomer.creditLimitOwnerHint}
              </p>
            )}
          </div>
        </section>

        <aside className="rounded-card border border-line bg-card p-3 lg:sticky lg:top-4">
          <h2 className="text-card-title font-bold text-ink">
            {strings.customers.add}
          </h2>
          <p className="mt-1 max-w-prose text-small text-muted">
            {strings.customers.newCustomer.subtitle}
          </p>
          <button
            type="submit"
            disabled={saving}
            className="mt-3 flex min-h-save w-full items-center justify-center rounded-control bg-primary px-4 text-small font-bold text-white disabled:opacity-60"
          >
            {saving
              ? strings.customers.newCustomer.saving
              : strings.customers.newCustomer.save}
          </button>
          <Link
            href="/customers"
            className="mt-2 flex min-h-control w-full items-center justify-center rounded-control border border-line px-3 text-small font-semibold text-muted"
          >
            {strings.customers.newCustomer.back}
          </Link>
        </aside>
      </form>
    </div>
  );
}
