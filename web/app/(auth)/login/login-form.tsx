"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { fieldInputClass } from "@/components/ui/field";
import { strings } from "@/lib/strings";

const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, strings.login.emailRequired)
    .email(strings.login.emailInvalid),
  password: z.string().min(1, strings.login.passwordRequired),
});

type LoginValues = z.infer<typeof loginSchema>;

type ErrorBody = {
  message?: unknown;
  field?: unknown;
};

export function LoginForm() {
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

    const parsed = loginSchema.safeParse(values);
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
        const message =
          typeof body?.message === "string"
            ? body.message
            : strings.login.unexpectedResponse;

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
      className="space-y-3"
      onSubmit={onSubmit}
      noValidate
      aria-describedby={formError ? "form-error" : undefined}
    >
      <div>
        <label
          className="block text-small font-bold text-muted"
          htmlFor="email"
        >
          {strings.login.email}
        </label>
        <input
          id="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          className={`${fieldInputClass} mt-1`}
          aria-invalid={errors.email ? "true" : "false"}
          aria-describedby={errors.email ? "email-error" : undefined}
          {...register("email")}
        />
        {errors.email?.message ? (
          <p id="email-error" className="mt-1 text-small text-danger">
            {errors.email.message}
          </p>
        ) : null}
      </div>

      <div>
        <label
          className="block text-small font-bold text-muted"
          htmlFor="password"
        >
          {strings.login.password}
        </label>
        <input
          id="password"
          type="password"
          autoComplete="current-password"
          className={`${fieldInputClass} mt-1`}
          aria-invalid={errors.password ? "true" : "false"}
          aria-describedby={passwordDescribedBy}
          {...register("password")}
        />
        {errors.password?.message ? (
          <p id="password-error" className="mt-1 text-small text-danger">
            {errors.password.message}
          </p>
        ) : null}
      </div>

      <button
        type="submit"
        disabled={isSubmitting}
        aria-busy={isSubmitting}
        className="min-h-save w-full rounded-control bg-primary px-3 text-small font-bold text-white disabled:opacity-60"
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
