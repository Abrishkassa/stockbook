"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { StatusPill } from "@/components/status-pill";
import type {
  ReceivingAccount,
  ReceivingAccountType,
} from "@/lib/api/types";
import { fmt } from "@/lib/i18n";
import { useStrings } from "@/lib/i18n/client";
import { localizedErrorMessage } from "@/lib/i18n/errors";
import type { Strings } from "@/lib/i18n/types";

type AccountSettingsProps = {
  accounts: ReceivingAccount[];
};

type Feedback = {
  tone: "success" | "error";
  message: string;
};

type FormState = {
  name: string;
  accountNumber: string;
  holderName: string;
  type: ReceivingAccountType;
};

const EMPTY_FORM: FormState = {
  name: "",
  accountNumber: "",
  holderName: "",
  type: "Bank",
};

function accountTypeLabel(
  type: ReceivingAccountType,
  strings: Strings,
): string {
  return strings.accounts.types[type];
}

export function AccountSettings({ accounts }: AccountSettingsProps) {
  const strings = useStrings();
  const router = useRouter();
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [editing, setEditing] = useState<ReceivingAccount | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [deactivatingId, setDeactivatingId] = useState<string | null>(
    null,
  );

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function resetForm() {
    setForm(EMPTY_FORM);
    setEditing(null);
  }

  function beginEdit(account: ReceivingAccount) {
    setEditing(account);
    setForm({
      name: account.name,
      accountNumber: account.accountNumber,
      holderName: account.holderName ?? "",
      type: account.type,
    });
    setFeedback(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function validate(): string | null {
    if (!form.name.trim()) return strings.accounts.validation.name;
    if (form.name.trim().length > 200) {
      return strings.accounts.validation.nameLength;
    }
    if (!form.accountNumber.trim()) {
      return strings.accounts.validation.accountNumber;
    }
    if (form.accountNumber.trim().length > 100) {
      return strings.accounts.validation.accountNumberLength;
    }
    if (form.holderName.trim().length > 200) {
      return strings.accounts.validation.holderLength;
    }
    return null;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    const validationError = validate();
    if (validationError) {
      setFeedback({ tone: "error", message: validationError });
      return;
    }

    setSaving(true);
    try {
      const response = await fetch(
        editing ? `/api/accounts/${editing.id}` : "/api/accounts",
        {
          method: editing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: form.name.trim(),
            accountNumber: form.accountNumber.trim(),
            holderName: form.holderName.trim() || null,
            type: form.type,
          }),
        },
      );

      if (response.status === 401) {
        router.push("/api/session/expired");
        return;
      }

      const body = (await response
        .json()
        .catch(() => null)) as { code?: unknown; message?: unknown } | null;
      if (!response.ok) {
        setFeedback({
          tone: "error",
          message: localizedErrorMessage(
            strings,
            typeof body?.code === "string" ? body.code : null,
            typeof body?.message === "string"
              ? body.message
              : strings.accounts.saveError,
          ),
        });
        return;
      }

      const name = form.name.trim();
      setFeedback({
        tone: "success",
        message: fmt(strings.accounts.saved, { name }),
      });
      resetForm();
      router.refresh();
    } catch {
      setFeedback({
        tone: "error",
        message: strings.errors.backendUnavailable,
      });
    } finally {
      setSaving(false);
    }
  }

  async function deactivate(account: ReceivingAccount) {
    setDeactivatingId(account.id);
    setFeedback(null);
    try {
      const response = await fetch(
        `/api/accounts/${account.id}/deactivate`,
        { method: "POST" },
      );

      if (response.status === 401) {
        router.push("/api/session/expired");
        return;
      }

      const body = (await response
        .json()
        .catch(() => null)) as { code?: unknown; message?: unknown } | null;
      if (!response.ok) {
        setFeedback({
          tone: "error",
          message: localizedErrorMessage(
            strings,
            typeof body?.code === "string" ? body.code : null,
            typeof body?.message === "string"
              ? body.message
              : strings.accounts.deactivateError,
          ),
        });
        return;
      }

      setConfirmingId(null);
      setFeedback({
        tone: "success",
        message: fmt(strings.accounts.deactivated, { name: account.name }),
      });
      if (editing?.id === account.id) resetForm();
      router.refresh();
    } catch {
      setFeedback({
        tone: "error",
        message: strings.errors.backendUnavailable,
      });
    } finally {
      setDeactivatingId(null);
    }
  }

  return (
    <div className="space-y-5">
      <header>
        <p className="text-small font-semibold text-primary">
          {strings.accounts.eyebrow}
        </p>
        <h1 className="mt-1 text-page-title font-bold text-ink">
          {strings.accounts.title}
        </h1>
        <p className="mt-2 max-w-prose text-muted">
          {strings.accounts.subtitle}
        </p>
      </header>

      {feedback ? (
        <div
          className={`rounded-card border p-4 text-small ${
            feedback.tone === "success"
              ? "border-primary/30 bg-primary-tint text-primary"
              : "border-danger/30 bg-danger-bg text-danger"
          }`}
          role={feedback.tone === "error" ? "alert" : "status"}
        >
          {feedback.message}
        </div>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:items-start">
        <form
          onSubmit={handleSubmit}
          className="rounded-card border border-line bg-card p-4 md:p-5 lg:sticky lg:top-8"
        >
          <h2 className="text-body font-bold text-ink">
            {editing ? strings.accounts.editTitle : strings.accounts.addTitle}
          </h2>
          <p className="mt-1 text-small text-muted">
            {strings.accounts.addHint}
          </p>

          <div className="mt-4 space-y-3">
            <div>
              <label
                htmlFor="account-name"
                className="block text-small font-semibold text-ink"
              >
                {strings.accounts.nameLabel}
              </label>
              <input
                id="account-name"
                type="text"
                maxLength={200}
                autoComplete="off"
                placeholder={strings.accounts.namePlaceholder}
                className="mt-1.5 h-12 w-full rounded-control border border-line bg-page px-3 text-body text-ink"
                value={form.name}
                onChange={(event) => update("name", event.target.value)}
              />
            </div>

            <div>
              <label
                htmlFor="account-type"
                className="block text-small font-semibold text-ink"
              >
                {strings.accounts.typeLabel}
              </label>
              <select
                id="account-type"
                className="mt-1.5 h-12 w-full rounded-control border border-line bg-page px-3 text-body text-ink"
                value={form.type}
                onChange={(event) =>
                  update("type", event.target.value as ReceivingAccountType)
                }
              >
                <option value="Bank">{strings.accounts.types.Bank}</option>
                <option value="MobileMoney">
                  {strings.accounts.types.MobileMoney}
                </option>
              </select>
            </div>

            <div>
              <label
                htmlFor="account-number"
                className="block text-small font-semibold text-ink"
              >
                {strings.accounts.accountNumberLabel}
              </label>
              <input
                id="account-number"
                type="text"
                maxLength={100}
                autoComplete="off"
                inputMode="numeric"
                placeholder={strings.accounts.accountNumberPlaceholder}
                className="mt-1.5 h-12 w-full rounded-control border border-line bg-page px-3 text-body tabular-nums text-ink"
                value={form.accountNumber}
                onChange={(event) =>
                  update("accountNumber", event.target.value)
                }
              />
            </div>

            <div>
              <label
                htmlFor="account-holder"
                className="block text-small font-semibold text-ink"
              >
                {strings.accounts.holderNameLabel}
              </label>
              <input
                id="account-holder"
                type="text"
                maxLength={200}
                autoComplete="off"
                placeholder={strings.accounts.holderNamePlaceholder}
                className="mt-1.5 h-12 w-full rounded-control border border-line bg-page px-3 text-body text-ink"
                value={form.holderName}
                onChange={(event) =>
                  update("holderName", event.target.value)
                }
              />
            </div>
          </div>

          <div className="mt-4 flex gap-2">
            <button
              type="submit"
              disabled={saving}
              className="min-h-touch flex-1 rounded-control bg-primary px-4 text-body font-bold text-white disabled:opacity-60"
            >
              {saving ? strings.accounts.saving : strings.accounts.save}
            </button>
            {editing ? (
              <button
                type="button"
                onClick={resetForm}
                className="min-h-touch rounded-control border border-line px-3 text-small font-semibold text-muted"
              >
                {strings.accounts.cancelEdit}
              </button>
            ) : null}
          </div>
        </form>

        <section
          aria-labelledby="account-list-heading"
          className="rounded-card border border-line bg-card p-4 md:p-5"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2
              id="account-list-heading"
              className="text-body font-bold text-ink"
            >
              {strings.accounts.listTitle}
            </h2>
            <p className="text-small text-muted">
              {fmt(strings.accounts.count, { count: accounts.length })}
            </p>
          </div>

          {accounts.length === 0 ? (
            <div className="mt-4 rounded-control border border-line bg-page/60 p-4 text-small text-muted">
              <p className="font-semibold text-ink">
                {strings.accounts.emptyTitle}
              </p>
              <p className="mt-1">{strings.accounts.emptyBody}</p>
            </div>
          ) : (
            <ul className="mt-4 space-y-3">
              {accounts.map((account) => (
                <li
                  key={account.id}
                  className={`rounded-control border border-line p-3 ${
                    account.isActive ? "bg-page/60" : "bg-card opacity-70"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-ink">
                        {account.name}
                      </p>
                      <p className="mt-0.5 text-small text-muted">
                        {accountTypeLabel(account.type, strings)} ·{" "}
                        {account.accountNumber}
                      </p>
                      {account.holderName ? (
                        <p className="mt-0.5 text-small text-muted">
                          {account.holderName}
                        </p>
                      ) : null}
                    </div>
                    <StatusPill
                      tone={account.isActive ? "success" : "neutral"}
                    >
                      {account.isActive
                        ? strings.accounts.active
                        : strings.accounts.inactive}
                    </StatusPill>
                  </div>

                  {account.isActive ? (
                    <div className="mt-3 flex flex-wrap gap-2 border-t border-row pt-3">
                      <button
                        type="button"
                        className="min-h-touch rounded-control border border-line px-3 text-small font-semibold text-ink"
                        onClick={() => beginEdit(account)}
                      >
                        {strings.accounts.edit}
                      </button>
                      {confirmingId === account.id ? (
                        <>
                          <button
                            type="button"
                            className="min-h-touch rounded-control bg-danger px-3 text-small font-bold text-white disabled:opacity-60"
                            disabled={deactivatingId === account.id}
                            onClick={() => void deactivate(account)}
                          >
                            {deactivatingId === account.id
                              ? strings.accounts.deactivating
                              : strings.accounts.deactivateConfirm}
                          </button>
                          <button
                            type="button"
                            className="min-h-touch rounded-control border border-line px-3 text-small font-semibold text-muted"
                            onClick={() => setConfirmingId(null)}
                          >
                            {strings.accounts.deactivateCancel}
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="min-h-touch rounded-control border border-line px-3 text-small font-semibold text-danger"
                          onClick={() => setConfirmingId(account.id)}
                        >
                          {strings.accounts.deactivate}
                        </button>
                      )}
                    </div>
                  ) : null}
                  {confirmingId === account.id ? (
                    <p className="mt-2 text-small text-muted">
                      {strings.accounts.deactivateHint}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
