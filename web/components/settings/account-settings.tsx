"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { StatusPill } from "@/components/status-pill";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { Field, fieldInputClass } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import type {
  ReceivingAccount,
  ReceivingAccountType,
} from "@/lib/api/types";
import { strings } from "@/lib/strings";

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

const rowActionClass =
  "inline-flex min-h-touch items-center rounded-action border border-line px-2 text-small font-semibold disabled:opacity-50 xl:min-h-remove";

function accountTypeLabel(type: ReceivingAccountType): string {
  return strings.accounts.types[type];
}

export function AccountSettings({ accounts }: AccountSettingsProps) {
  const router = useRouter();
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [editing, setEditing] = useState<ReceivingAccount | null>(null);
  const [saving, setSaving] = useState(false);
  const [formFeedback, setFormFeedback] = useState<Feedback | null>(null);
  const [listFeedback, setListFeedback] = useState<Feedback | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [deactivatingId, setDeactivatingId] = useState<string | null>(
    null,
  );

  const confirmAccount =
    accounts.find((account) => account.id === confirmingId) ?? null;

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
    setFormFeedback(null);
    setListFeedback(null);
    setConfirmingId(null);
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
    setFormFeedback(null);

    const validationError = validate();
    if (validationError) {
      setFormFeedback({ tone: "error", message: validationError });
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
        .catch(() => null)) as { message?: unknown } | null;
      if (!response.ok) {
        setFormFeedback({
          tone: "error",
          message:
            typeof body?.message === "string"
              ? body.message
              : strings.accounts.saveError,
        });
        return;
      }

      const name = form.name.trim();
      setFormFeedback({
        tone: "success",
        message: strings.accounts.saved(name),
      });
      resetForm();
      router.refresh();
    } catch {
      setFormFeedback({
        tone: "error",
        message: strings.errors.backendUnavailable,
      });
    } finally {
      setSaving(false);
    }
  }

  async function deactivate(account: ReceivingAccount) {
    setDeactivatingId(account.id);
    setListFeedback(null);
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
        .catch(() => null)) as { message?: unknown } | null;
      if (!response.ok) {
        setListFeedback({
          tone: "error",
          message:
            typeof body?.message === "string"
              ? body.message
              : strings.accounts.deactivateError,
        });
        return;
      }

      setConfirmingId(null);
      setListFeedback({
        tone: "success",
        message: strings.accounts.deactivated(account.name),
      });
      if (editing?.id === account.id) resetForm();
      router.refresh();
    } catch {
      setListFeedback({
        tone: "error",
        message: strings.errors.backendUnavailable,
      });
    } finally {
      setDeactivatingId(null);
    }
  }

  const columns: DataTableColumn<ReceivingAccount>[] = [
    {
      key: "account",
      header: strings.accounts.nameLabel,
      cell: (account) => (
        <div className="min-w-0">
          <p title={account.name} className="truncate font-bold text-ink">
            {account.name}
          </p>
          <p
            title={account.holderName ?? undefined}
            className="truncate text-small text-muted"
          >
            {accountTypeLabel(account.type)}
            {account.holderName ? ` · ${account.holderName}` : ""}
          </p>
        </div>
      ),
      title: (account) => account.name,
      width: "16rem",
    },
    {
      key: "number",
      header: strings.accounts.accountNumberLabel,
      cell: (account) => (
        <span
          title={account.accountNumber}
          className="block truncate text-small tabular-nums text-ink"
        >
          {account.accountNumber}
        </span>
      ),
      width: "10rem",
    },
    {
      key: "status",
      header: strings.accounts.active,
      cell: (account) => (
        <StatusPill tone={account.isActive ? "success" : "neutral"}>
          {account.isActive
            ? strings.accounts.active
            : strings.accounts.inactive}
        </StatusPill>
      ),
      width: "6rem",
    },
    {
      key: "actions",
      header: <span className="sr-only">{strings.accounts.edit}</span>,
      cell: (account) =>
        account.isActive ? (
          <span className="flex items-center justify-end gap-1">
            <button
              type="button"
              className={`${rowActionClass} text-primary`}
              onClick={() => beginEdit(account)}
              aria-label={`${strings.accounts.edit}: ${account.name}`}
            >
              {strings.accounts.edit}
            </button>
            <button
              type="button"
              disabled={deactivatingId === account.id}
              className={`${rowActionClass} border-danger/40 text-danger`}
              onClick={() => {
                setConfirmingId(account.id);
                setListFeedback(null);
              }}
              aria-label={`${strings.accounts.deactivate}: ${account.name}`}
            >
              {strings.accounts.deactivate}
            </button>
          </span>
        ) : (
          <span className="text-small text-muted">—</span>
        ),
      width: "11rem",
    },
  ];

  return (
    <div className="space-y-3">
      <PageHeader
        title={strings.accounts.title}
        hint={`${strings.accounts.subtitle} · ${strings.accounts.count(
          accounts.length,
        )}`}
      />

      <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_20rem] xl:items-start">
        <section
          aria-labelledby="account-list-heading"
          className="min-w-0 rounded-card border border-line bg-card p-3"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2
              id="account-list-heading"
              className="text-card-title font-bold text-ink"
            >
              {strings.accounts.listTitle}
            </h2>
            <p className="text-small font-semibold text-muted">
              {strings.accounts.count(accounts.length)}
            </p>
          </div>

          {listFeedback ? (
            <p
              role={listFeedback.tone === "error" ? "alert" : "status"}
              className={`mt-2 rounded-control border px-2 py-1 text-small ${
                listFeedback.tone === "error"
                  ? "border-danger/30 bg-danger-tint text-danger"
                  : "border-primary/30 bg-primary-tint text-primary"
              }`}
            >
              {listFeedback.message}
            </p>
          ) : null}

          {confirmAccount ? (
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-control border border-danger/30 bg-danger-tint p-2">
              <p className="min-w-0 flex-1 truncate text-small font-bold text-danger">
                {strings.accounts.deactivateFor(confirmAccount.name)}
              </p>
              <button
                type="button"
                disabled={deactivatingId === confirmAccount.id}
                onClick={() => void deactivate(confirmAccount)}
                className="min-h-touch rounded-action bg-danger px-2 text-small font-bold text-white disabled:opacity-60 xl:min-h-remove"
              >
                {deactivatingId === confirmAccount.id
                  ? strings.accounts.deactivating
                  : strings.accounts.deactivateConfirm}
              </button>
              <button
                type="button"
                disabled={deactivatingId === confirmAccount.id}
                onClick={() => setConfirmingId(null)}
                className="min-h-touch rounded-action border border-line bg-card px-2 text-small font-semibold text-muted disabled:opacity-60 xl:min-h-remove"
              >
                {strings.accounts.deactivateCancel}
              </button>
            </div>
          ) : null}

          <div className="mt-2">
            <DataTable
              label={strings.accounts.listTitle}
              columns={columns}
              rows={accounts}
              rowKey={(account) => account.id}
              bare
              desktopFixed
              desktopMinWidthClass="min-w-[43rem]"
              empty={
                <div className="rounded-control border border-line bg-page/60 p-3">
                  <p className="font-semibold text-ink">
                    {strings.accounts.emptyTitle}
                  </p>
                  <p className="mt-1 text-small text-muted">
                    {strings.accounts.emptyBody}
                  </p>
                </div>
              }
              mobileRow={(account) => (
                <div className="space-y-2 px-3 py-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-small font-bold text-ink">
                        {account.name}
                      </p>
                      <p className="truncate text-small text-muted">
                        {accountTypeLabel(account.type)} ·{" "}
                        {account.accountNumber}
                      </p>
                      {account.holderName ? (
                        <p className="truncate text-small text-muted">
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
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => beginEdit(account)}
                        className="min-h-touch rounded-control border border-line px-3 text-small font-semibold text-primary"
                      >
                        {strings.accounts.edit}
                      </button>
                      <button
                        type="button"
                        disabled={deactivatingId === account.id}
                        onClick={() => {
                          setConfirmingId(account.id);
                          setListFeedback(null);
                        }}
                        className="min-h-touch rounded-control border border-line px-3 text-small font-semibold text-danger"
                      >
                        {strings.accounts.deactivate}
                      </button>
                    </div>
                  ) : null}
                </div>
              )}
            />
          </div>
        </section>

        <aside className="order-first rounded-card border border-line bg-card p-3 xl:order-last xl:sticky xl:top-4">
          <h2 className="text-card-title font-bold text-ink">
            {editing
              ? strings.accounts.editTitle
              : strings.accounts.addTitle}
          </h2>
          <p className="mt-1 text-small text-muted">
            {strings.accounts.addHint}
          </p>

          <form onSubmit={handleSubmit} className="mt-2 space-y-2">
            <Field
              label={strings.accounts.nameLabel}
              htmlFor="account-name"
            >
              <input
                id="account-name"
                type="text"
                maxLength={200}
                autoComplete="off"
                placeholder={strings.accounts.namePlaceholder}
                className={fieldInputClass}
                value={form.name}
                onChange={(event) => update("name", event.target.value)}
              />
            </Field>

            <Field
              label={strings.accounts.typeLabel}
              htmlFor="account-type"
            >
              <select
                id="account-type"
                className={fieldInputClass}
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
            </Field>

            <Field
              label={strings.accounts.accountNumberLabel}
              htmlFor="account-number"
            >
              <input
                id="account-number"
                type="text"
                maxLength={100}
                autoComplete="off"
                inputMode="numeric"
                placeholder={strings.accounts.accountNumberPlaceholder}
                className={`${fieldInputClass} tabular-nums`}
                value={form.accountNumber}
                onChange={(event) =>
                  update("accountNumber", event.target.value)
                }
              />
            </Field>

            <Field
              label={strings.accounts.holderNameLabel}
              htmlFor="account-holder"
            >
              <input
                id="account-holder"
                type="text"
                maxLength={200}
                autoComplete="off"
                placeholder={strings.accounts.holderNamePlaceholder}
                className={fieldInputClass}
                value={form.holderName}
                onChange={(event) =>
                  update("holderName", event.target.value)
                }
              />
            </Field>

            <div className="flex gap-2">
              <button
                type="submit"
                disabled={saving}
                className="min-h-save flex-1 rounded-control bg-primary px-3 text-small font-bold text-white disabled:opacity-60"
              >
                {saving ? strings.accounts.saving : strings.accounts.save}
              </button>
              {editing ? (
                <button
                  type="button"
                  onClick={resetForm}
                  className="min-h-control rounded-control border border-line px-3 text-small font-semibold text-muted"
                >
                  {strings.accounts.cancelEdit}
                </button>
              ) : null}
            </div>
          </form>

          {formFeedback ? (
            <p
              role={formFeedback.tone === "error" ? "alert" : "status"}
              className={`mt-2 text-small ${
                formFeedback.tone === "error"
                  ? "text-danger"
                  : "font-semibold text-primary"
              }`}
            >
              {formFeedback.message}
            </p>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
