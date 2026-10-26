"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { parseCreditLimit } from "@/lib/customers";
import { expireSession } from "@/lib/client/session";
import { strings } from "@/lib/strings";

const customerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, strings.customers.newCustomer.nameRequired)
    .max(200, strings.customers.newCustomer.nameTooLong),
  phone: z.string().trim().max(40, strings.customers.newCustomer.phoneTooLong),
});

type FormValues = z.infer<typeof customerSchema> & {
  creditLimit: string;
};

type ErrorBody = {
  message?: unknown;
  field?: unknown;
};

type NewCustomerFormProps = {
  canSetCreditLimit: boolean;
};

export function NewCustomerForm({ canSetCreditLimit }: NewCustomerFormProps) {
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    setError,
    clearErrors,
  } = useForm<FormValues>({
    defaultValues: { name: "", phone: "", creditLimit: "" },
  });

  const onSubmit = handleSubmit(async (values) => {
    clearErrors();
    setFormError(null);

    const parsed = customerSchema.safeParse(values);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (field === "name" || field === "phone") {
          setError(field, { message: issue.message });
        }
      }
      return;
    }

    let creditLimit: number | null = null;
    if (canSetCreditLimit && values.creditLimit.trim().length > 0) {
      const parsedLimit = parseCreditLimit(values.creditLimit);
      if (!parsedLimit.ok) {
        setError("creditLimit", { message: parsedLimit.message });
        return;
      }
      creditLimit = parsedLimit.parsed.amount;
    }

    try {
      const response = await fetch("/api/customers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: parsed.data.name,
          phone: parsed.data.phone.length > 0 ? parsed.data.phone : null,
          creditLimit,
        }),
      });

      if (response.status === 401) {
        expireSession();
        return;
      }

      const body = (await response
        .json()
        .catch(() => null)) as ErrorBody | null;

      if (!response.ok) {
        const message =
          typeof body?.message === "string"
            ? body.message
            : strings.customers.newCustomer.invalidRequest;

        if (body?.field === "name" || body?.field === "creditLimit") {
          setError(body.field, { message });
        } else {
          setFormError(message);
        }
        return;
      }

      router.push("/customers");
      router.refresh();
    } catch {
      setFormError(strings.errors.backendUnavailable);
    }
  });

  return (
    <div className="space-y-6">
      <header>
        <Link
          href="/customers"
          className="text-small font-semibold text-primary underline underline-offset-4"
        >
          {strings.customers.newCustomer.back}
        </Link>
        <h1 className="mt-2 text-page-title font-bold text-ink">
          {strings.customers.newCustomer.title}
        </h1>
      </header>

      <form
        className="max-w-xl space-y-5 rounded-card border border-line bg-card p-5 md:p-6"
        onSubmit={onSubmit}
        noValidate
      >
        <div>
          <label
            htmlFor="customer-name"
            className="block text-small font-semibold text-ink"
          >
            {strings.customers.newCustomer.name}
          </label>
          <input
            id="customer-name"
            className="mt-2 h-12 w-full rounded-control border border-line bg-card px-3 text-body text-ink"
            aria-invalid={errors.name ? "true" : "false"}
            aria-describedby={errors.name ? "customer-name-error" : undefined}
            {...register("name")}
          />
          {errors.name?.message ? (
            <p
              id="customer-name-error"
              className="mt-2 text-small text-danger"
            >
              {errors.name.message}
            </p>
          ) : null}
        </div>

        <div>
          <label
            htmlFor="customer-phone"
            className="block text-small font-semibold text-ink"
          >
            {strings.customers.newCustomer.phone}
          </label>
          <input
            id="customer-phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            className="mt-2 h-12 w-full rounded-control border border-line bg-card px-3 text-body text-ink"
            aria-invalid={errors.phone ? "true" : "false"}
            aria-describedby={
              errors.phone ? "customer-phone-error" : "customer-phone-hint"
            }
            {...register("phone")}
          />
          {errors.phone?.message ? (
            <p
              id="customer-phone-error"
              className="mt-2 text-small text-danger"
            >
              {errors.phone.message}
            </p>
          ) : (
            <p id="customer-phone-hint" className="mt-2 text-small text-muted">
              {strings.customers.newCustomer.phoneHint}
            </p>
          )}
        </div>

        {canSetCreditLimit ? (
          <div>
            <label
              htmlFor="customer-credit-limit"
              className="block text-small font-semibold text-ink"
            >
              {strings.customers.newCustomer.creditLimit}
            </label>
            <input
              id="customer-credit-limit"
              inputMode="decimal"
              placeholder="0.00"
              className="mt-2 h-12 w-full rounded-control border border-line bg-card px-3 text-body text-ink"
              aria-invalid={errors.creditLimit ? "true" : "false"}
              aria-describedby={
                errors.creditLimit
                  ? "customer-credit-limit-error"
                  : "customer-credit-limit-hint"
              }
              {...register("creditLimit")}
            />
            {errors.creditLimit?.message ? (
              <p
                id="customer-credit-limit-error"
                className="mt-2 text-small text-danger"
              >
                {errors.creditLimit.message}
              </p>
            ) : (
              <p
                id="customer-credit-limit-hint"
                className="mt-2 text-small text-muted"
              >
                {strings.customers.newCustomer.creditLimitHint}
              </p>
            )}
          </div>
        ) : null}

        <button
          type="submit"
          disabled={isSubmitting}
          aria-busy={isSubmitting}
          className="h-12 w-full rounded-control bg-primary px-4 text-body font-bold text-white disabled:opacity-60 md:w-auto"
        >
          {isSubmitting
            ? strings.customers.newCustomer.saving
            : strings.customers.newCustomer.save}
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
