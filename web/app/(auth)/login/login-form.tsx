"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { useStrings } from "@/lib/i18n/client";
import { localizedErrorMessage } from "@/lib/i18n/errors";
import type { Strings } from "@/lib/i18n/types";

function loginSchemaFor(strings: Strings) {
  return z.object({
    email: z
      .string()
      .trim()
      .min(1, strings.login.emailRequired)
      .email(strings.login.emailInvalid),
    password: z.string().min(1, strings.login.passwordRequired),
  });
}

type LoginValues = {
  email: string;
  password: string;
};

type ErrorBody = {
  code?: unknown;
  message?: unknown;
  field?: unknown;
};

export function LoginForm() {
  const strings = useStrings();
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    setError,
    clearErrors,
  } = useForm<LoginValues>({
    defaultValues: { email: "", password: "" },
  });

  const passwordDescribedBy = errors.password ? "password-error" : undefined;

  const onSubmit = handleSubmit(async (values) => {
    clearErrors();
    setFormError(null);

    const parsed = loginSchemaFor(strings).safeParse(values);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (field === "email" || field === "password") {
          setError(field, { message: issue.message });
        }
      }
      return;
    }

    try {
      const response = await fetch("/api/session/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const body = (await response
        .json()
        .catch(() => null)) as ErrorBody | null;

      if (!response.ok) {
        const message = localizedErrorMessage(
          strings,
          typeof body?.code === "string" ? body.code : null,
          typeof body?.message === "string"
            ? body.message
            : strings.login.unexpectedResponse,
        );

        if (body?.field === "email" || body?.field === "password") {
          setError(body.field, { message });
        } else {
          setFormError(message);
        }
        return;
      }

      router.replace("/");
      router.refresh();
    } catch {
      setFormError(strings.login.backendUnavailable);
    }
  });

  return (
    <form
      className="space-y-5"
      onSubmit={onSubmit}
      noValidate
      aria-describedby={formError ? "form-error" : undefined}
    >
      <div>
        <label
          className="block text-small font-semibold text-ink"
          htmlFor="email"
        >
          {strings.login.email}
        </label>
        <input
          id="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          className="mt-2 min-h-12 w-full rounded-control border border-line bg-card px-3 py-2 text-body text-ink focus-visible:border-primary"
          aria-invalid={errors.email ? "true" : "false"}
          aria-describedby={errors.email ? "email-error" : undefined}
          {...register("email")}
        />
        {errors.email?.message ? (
          <p id="email-error" className="mt-2 text-small text-danger">
            {errors.email.message}
          </p>
        ) : null}
      </div>

      <div>
        <label
          className="block text-small font-semibold text-ink"
          htmlFor="password"
        >
          {strings.login.password}
        </label>
        <input
          id="password"
          type="password"
          autoComplete="current-password"
          className="mt-2 min-h-12 w-full rounded-control border border-line bg-card px-3 py-2 text-body text-ink focus-visible:border-primary"
          aria-invalid={errors.password ? "true" : "false"}
          aria-describedby={passwordDescribedBy}
          {...register("password")}
        />
        {errors.password?.message ? (
          <p id="password-error" className="mt-2 text-small text-danger">
            {errors.password.message}
          </p>
        ) : null}
      </div>

      <button
        type="submit"
        disabled={isSubmitting}
        aria-busy={isSubmitting}
        className="min-h-14 w-full rounded-control bg-primary px-4 py-3 text-body font-bold text-white disabled:opacity-60"
      >
        {strings.login.submit}
      </button>

      {formError ? (
        <p id="form-error" className="text-small text-danger" role="alert">
          {formError}
        </p>
      ) : null}
    </form>
  );
}
