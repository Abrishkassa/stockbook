"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { StatusPill } from "@/components/status-pill";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { Field, fieldInputClass } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import type { Role, UserSummary } from "@/lib/api/types";
import { ROLES } from "@/lib/roles";
import { strings } from "@/lib/strings";

type UserManagerProps = {
  users: UserSummary[];
  currentUserId: string;
};

type ErrorBody = { message?: unknown };

const ROLE_OPTIONS: Role[] = [
  ROLES.owner,
  ROLES.sales,
  ROLES.warehouse,
  ROLES.accountant,
];

type Feedback = {
  tone: "success" | "error";
  message: string;
};

type OneTimePassword = {
  userId: string;
  name: string;
  password: string;
};

const rowActionClass =
  "inline-flex min-h-touch items-center rounded-action border border-line px-2 text-small font-semibold disabled:opacity-50 xl:min-h-remove";

export function UserManager({ users, currentUserId }: UserManagerProps) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [newRole, setNewRole] = useState<Role>(ROLES.sales);
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [addSaved, setAddSaved] = useState<string | null>(null);
  const [roleDrafts, setRoleDrafts] = useState<Record<string, string>>(() =>
    Object.fromEntries(users.map((user) => [user.id, user.role ?? ""])),
  );
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [resetId, setResetId] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [oneTime, setOneTime] = useState<OneTimePassword | null>(null);
  const [copied, setCopied] = useState(false);

  const resetUser = users.find((user) => user.id === resetId) ?? null;
  const confirmUser = users.find((user) => user.id === confirmingId) ?? null;

  function clearActions() {
    setResetId(null);
    setConfirmingId(null);
    setNewPassword("");
  }

  async function addUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (adding) return;

    if (!email.trim()) {
      setAddError(strings.users.validation.emailRequired);
      return;
    }
    if (!displayName.trim()) {
      setAddError(strings.users.validation.nameRequired);
      return;
    }
    if (!password) {
      setAddError(strings.users.validation.passwordRequired);
      return;
    }

    setAdding(true);
    setAddError(null);
    setAddSaved(null);
    try {
      const response = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          displayName: displayName.trim(),
          password,
          role: newRole,
        }),
      });

      if (response.status === 401) {
        router.push("/api/session/expired");
        return;
      }

      if (!response.ok) {
        const body = (await response
          .json()
          .catch(() => null)) as ErrorBody | null;
        setAddError(
          typeof body?.message === "string"
            ? body.message
            : strings.users.addError,
        );
        return;
      }

      const created = (await response.json()) as UserSummary;
      setAddSaved(strings.users.addSaved(created.displayName));
      setEmail("");
      setDisplayName("");
      setPassword("");
      setNewRole(ROLES.sales);
      router.refresh();
    } catch {
      setAddError(strings.errors.backendUnavailable);
    } finally {
      setAdding(false);
    }
  }

  async function saveRole(user: UserSummary) {
    if (busyId) return;
    const role = roleDrafts[user.id] ?? user.role ?? "";
    if (!role || role === user.role) return;

    setBusyId(user.id);
    setFeedback(null);
    clearActions();
    try {
      const response = await fetch(
        `/api/users/${encodeURIComponent(user.id)}/role`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role }),
        },
      );

      if (response.status === 401) {
        router.push("/api/session/expired");
        return;
      }

      if (!response.ok) {
        const body = (await response
          .json()
          .catch(() => null)) as ErrorBody | null;
        setFeedback({
          tone: "error",
          message:
            typeof body?.message === "string"
              ? body.message
              : strings.users.roleError,
        });
        return;
      }

      setFeedback({
        tone: "success",
        message: strings.users.roleSaved(user.displayName),
      });
      router.refresh();
    } catch {
      setFeedback({
        tone: "error",
        message: strings.errors.backendUnavailable,
      });
    } finally {
      setBusyId(null);
    }
  }

  async function deactivate(user: UserSummary) {
    if (busyId) return;

    setBusyId(user.id);
    setFeedback(null);
    try {
      const response = await fetch(
        `/api/users/${encodeURIComponent(user.id)}/deactivate`,
        { method: "PATCH" },
      );

      if (response.status === 401) {
        router.push("/api/session/expired");
        return;
      }

      if (!response.ok) {
        const body = (await response
          .json()
          .catch(() => null)) as ErrorBody | null;
        setFeedback({
          tone: "error",
          message:
            typeof body?.message === "string"
              ? body.message
              : strings.users.deactivateError,
        });
        return;
      }

      setConfirmingId(null);
      setFeedback({
        tone: "success",
        message: strings.users.deactivated(user.displayName),
      });
      router.refresh();
    } catch {
      setFeedback({
        tone: "error",
        message: strings.errors.backendUnavailable,
      });
    } finally {
      setBusyId(null);
    }
  }

  async function resetPassword(
    event: FormEvent<HTMLFormElement>,
    user: UserSummary,
  ) {
    event.preventDefault();
    if (busyId) return;
    if (!newPassword) {
      setFeedback({
        tone: "error",
        message: strings.users.validation.newPasswordRequired,
      });
      return;
    }

    setBusyId(user.id);
    setFeedback(null);
    try {
      const response = await fetch(
        `/api/users/${encodeURIComponent(user.id)}/reset-password`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ newPassword }),
        },
      );

      if (response.status === 401) {
        router.push("/api/session/expired");
        return;
      }

      if (!response.ok) {
        const body = (await response
          .json()
          .catch(() => null)) as ErrorBody | null;
        setFeedback({
          tone: "error",
          message:
            typeof body?.message === "string"
              ? body.message
              : strings.users.resetError,
        });
        return;
      }

      setOneTime({
        userId: user.id,
        name: user.displayName,
        password: newPassword,
      });
      setCopied(false);
      setResetId(null);
      setNewPassword("");
      setFeedback(null);
      router.refresh();
    } catch {
      setFeedback({
        tone: "error",
        message: strings.errors.backendUnavailable,
      });
    } finally {
      setBusyId(null);
    }
  }

  async function copyPassword() {
    if (!oneTime) return;
    try {
      await navigator.clipboard.writeText(oneTime.password);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  const columns: DataTableColumn<UserSummary>[] = [
    {
      key: "member",
      header: strings.users.listTitle,
      cell: (user) => (
        <div className="min-w-0">
          <p
            title={user.displayName}
            className="truncate font-bold text-ink"
          >
            {user.displayName}
            {user.id === currentUserId ? (
              <span className="ml-1.5 text-small font-semibold text-muted">
                ({strings.users.you})
              </span>
            ) : null}
          </p>
          <p title={user.email ?? undefined} className="truncate text-small text-muted">
            {user.email ?? "—"}
          </p>
        </div>
      ),
      title: (user) => user.displayName,
      width: "14rem",
    },
    {
      key: "role",
      header: strings.users.role,
      cell: (user) => {
        const isSelf = user.id === currentUserId;
        const selectedRole = roleDrafts[user.id] ?? user.role ?? "";

        if (!user.isActive) {
          return (
            <span className="flex items-center gap-1.5">
              <span className="truncate text-small text-muted">
                {user.role ? strings.users.roles[user.role] : "—"}
              </span>
              <StatusPill tone="neutral">{strings.users.inactive}</StatusPill>
            </span>
          );
        }

        return (
          <span className="flex items-center gap-1">
            <select
              value={selectedRole}
              disabled={isSelf || busyId === user.id}
              aria-label={`${strings.users.role}: ${user.displayName}`}
              onChange={(event) =>
                setRoleDrafts((current) => ({
                  ...current,
                  [user.id]: event.target.value,
                }))
              }
              className="min-h-control min-w-0 flex-1 rounded-rail border border-line bg-card px-1.5 text-small text-ink disabled:opacity-60"
            >
              {ROLE_OPTIONS.map((role) => (
                <option key={role} value={role}>
                  {strings.users.roles[role]}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={
                isSelf || busyId === user.id || selectedRole === user.role
              }
              onClick={() => void saveRole(user)}
              aria-label={`${strings.users.saveRole}: ${user.displayName}`}
              className={rowActionClass}
            >
              {busyId === user.id
                ? strings.users.savingRole
                : strings.users.saveRole}
            </button>
          </span>
        );
      },
      width: "13rem",
    },
    {
      key: "actions",
      header: <span className="sr-only">{strings.users.reset}</span>,
      cell: (user) => {
        if (!user.isActive) {
          return <span className="text-small text-muted">—</span>;
        }

        return (
          <span className="flex items-center justify-end gap-1">
            <button
              type="button"
              disabled={busyId === user.id}
              onClick={() => {
                setResetId(user.id);
                setConfirmingId(null);
                setOneTime(null);
                setNewPassword("");
                setFeedback(null);
              }}
              aria-label={`${strings.users.reset}: ${user.displayName}`}
              className={`${rowActionClass} text-primary`}
            >
              {strings.users.resetAction}
            </button>
            {user.id === currentUserId ? (
              <span className="text-small text-muted">
                {strings.users.you}
              </span>
            ) : (
              <button
                type="button"
                disabled={busyId === user.id}
                onClick={() => {
                  setConfirmingId(user.id);
                  setResetId(null);
                  setOneTime(null);
                  setFeedback(null);
                }}
                aria-label={`${strings.users.deactivate}: ${user.displayName}`}
                className={`${rowActionClass} border-danger/40 text-danger`}
              >
                {strings.users.deactivate}
              </button>
            )}
          </span>
        );
      },
      width: "11rem",
    },
  ];

  return (
    <div className="space-y-3">
      <PageHeader
        title={strings.users.title}
        hint={`${strings.users.subtitle} · ${strings.users.count(users.length)}`}
      />

      <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_20rem] xl:items-start">
        <section
          aria-labelledby="user-list-heading"
          className="min-w-0 rounded-card border border-line bg-card p-3"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2
              id="user-list-heading"
              className="text-card-title font-bold text-ink"
            >
              {strings.users.listTitle}
            </h2>
            <p className="text-small font-semibold text-muted">
              {strings.users.count(users.length)}
            </p>
          </div>

          {feedback ? (
            <p
              role={feedback.tone === "error" ? "alert" : "status"}
              className={`mt-2 rounded-control border px-2 py-1 text-small ${
                feedback.tone === "error"
                  ? "border-danger/30 bg-danger-tint text-danger"
                  : "border-primary/30 bg-primary-tint text-primary"
              }`}
            >
              {feedback.message}
            </p>
          ) : null}

          {oneTime ? (
            <div
              role="status"
              className="mt-2 rounded-control border border-primary/30 bg-primary-tint p-2"
            >
              <p className="text-small font-bold text-primary">
                {strings.users.oneTimeTitle(oneTime.name)}
              </p>
              <div className="mt-1 flex items-center gap-1.5">
                <code
                  title={oneTime.password}
                  className="min-w-0 flex-1 truncate rounded-rail border border-line bg-card px-2 py-1 text-small font-bold text-ink"
                >
                  {oneTime.password}
                </code>
                <button
                  type="button"
                  onClick={() => void copyPassword()}
                  className="inline-flex min-h-touch items-center rounded-action border border-line bg-card px-2 text-small font-semibold text-primary xl:min-h-remove"
                >
                  {copied
                    ? strings.users.passwordCopied
                    : strings.users.copyPassword}
                </button>
                <button
                  type="button"
                  onClick={() => setOneTime(null)}
                  className="inline-flex min-h-touch items-center rounded-action border border-line bg-card px-2 text-small font-semibold text-muted xl:min-h-remove"
                >
                  {strings.users.done}
                </button>
              </div>
              <p className="mt-1 text-small text-muted">
                {strings.users.oneTimeHint}
              </p>
            </div>
          ) : null}

          {resetUser ? (
            <form
              onSubmit={(event) => void resetPassword(event, resetUser)}
              className="mt-2 rounded-control border border-line bg-page/60 p-2"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="min-w-0 truncate text-small font-bold text-ink">
                  {strings.users.resetFor(resetUser.displayName)}
                </p>
                <button
                  type="button"
                  onClick={clearActions}
                  className="inline-flex min-h-touch shrink-0 items-center rounded-action border border-line bg-card px-2 text-small font-semibold text-muted xl:min-h-remove"
                >
                  {strings.users.cancel}
                </button>
              </div>
              <div className="mt-1.5 flex items-end gap-1.5">
                <Field
                  label={strings.users.newPassword}
                  htmlFor="reset-password"
                  hint={strings.users.passwordHint}
                  className="flex-1"
                >
                  <input
                    id="reset-password"
                    type="password"
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                    autoComplete="new-password"
                    className={fieldInputClass}
                  />
                </Field>
                <button
                  type="submit"
                  disabled={busyId === resetUser.id || !newPassword}
                  className="min-h-save shrink-0 rounded-control bg-primary px-3 text-small font-bold text-white disabled:opacity-60"
                >
                  {busyId === resetUser.id
                    ? strings.users.resetting
                    : strings.users.resetSubmit}
                </button>
              </div>
              <p className="mt-1 text-small text-muted">
                {strings.users.resetHint}
              </p>
            </form>
          ) : null}

          {confirmUser ? (
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-control border border-danger/30 bg-danger-tint p-2">
              <p className="min-w-0 flex-1 truncate text-small font-bold text-danger">
                {strings.users.deactivateFor(confirmUser.displayName)}
              </p>
              <button
                type="button"
                disabled={busyId === confirmUser.id}
                onClick={() => void deactivate(confirmUser)}
                className="min-h-touch rounded-action bg-danger px-2 text-small font-bold text-white disabled:opacity-60 xl:min-h-remove"
              >
                {busyId === confirmUser.id
                  ? strings.users.deactivating
                  : strings.users.deactivateConfirm}
              </button>
              <button
                type="button"
                disabled={busyId === confirmUser.id}
                onClick={() => setConfirmingId(null)}
                className="min-h-touch rounded-action border border-line bg-card px-2 text-small font-semibold text-muted disabled:opacity-60 xl:min-h-remove"
              >
                {strings.users.deactivateCancel}
              </button>
            </div>
          ) : null}

          <div className="mt-2">
            <DataTable
              label={strings.users.listTitle}
              columns={columns}
              rows={users}
              rowKey={(user) => user.id}
              bare
              desktopFixed
              desktopMinWidthClass="min-w-[38rem]"
              empty={
                <div className="rounded-control border border-line bg-page/60 p-3">
                  <p className="font-semibold text-ink">
                    {strings.users.emptyTitle}
                  </p>
                  <p className="mt-1 text-small text-muted">
                    {strings.users.emptyBody}
                  </p>
                </div>
              }
              mobileRow={(user) => {
                const isSelf = user.id === currentUserId;
                const selectedRole =
                  roleDrafts[user.id] ?? user.role ?? "";
                return (
                  <div className="space-y-2 px-3 py-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-small font-bold text-ink">
                          {user.displayName}
                          {isSelf ? ` (${strings.users.you})` : ""}
                        </p>
                        <p className="truncate text-small text-muted">
                          {user.email ?? "—"}
                        </p>
                      </div>
                      <StatusPill
                        tone={user.isActive ? "success" : "neutral"}
                      >
                        {user.isActive
                          ? strings.users.active
                          : strings.users.inactive}
                      </StatusPill>
                    </div>
                    {user.isActive ? (
                      <div className="flex items-end gap-2">
                        <label className="min-w-0 flex-1 text-small font-bold text-muted">
                          {strings.users.role}
                          <select
                            value={selectedRole}
                            disabled={isSelf || busyId === user.id}
                            onChange={(event) =>
                              setRoleDrafts((current) => ({
                                ...current,
                                [user.id]: event.target.value,
                              }))
                            }
                            className="mt-1 flex min-h-touch w-full rounded-rail border border-line bg-card px-2 text-body text-ink disabled:opacity-60"
                          >
                            {ROLE_OPTIONS.map((role) => (
                              <option key={role} value={role}>
                                {strings.users.roles[role]}
                              </option>
                            ))}
                          </select>
                        </label>
                        <button
                          type="button"
                          disabled={
                            isSelf ||
                            busyId === user.id ||
                            selectedRole === user.role
                          }
                          onClick={() => void saveRole(user)}
                          className="min-h-touch rounded-control border border-line px-3 text-small font-bold text-primary disabled:opacity-50"
                        >
                          {strings.users.saveRole}
                        </button>
                      </div>
                    ) : null}
                    {user.isActive ? (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={busyId === user.id}
                          onClick={() => {
                            setResetId(user.id);
                            setConfirmingId(null);
                            setOneTime(null);
                            setNewPassword("");
                            setFeedback(null);
                          }}
                          className="min-h-touch rounded-control border border-line px-3 text-small font-bold text-primary disabled:opacity-50"
                        >
                          {strings.users.resetAction}
                        </button>
                        {isSelf ? null : (
                          <button
                            type="button"
                            disabled={busyId === user.id}
                            onClick={() => {
                              setConfirmingId(user.id);
                              setResetId(null);
                              setOneTime(null);
                              setFeedback(null);
                            }}
                            className="min-h-touch rounded-control border border-danger/40 px-3 text-small font-bold text-danger disabled:opacity-50"
                          >
                            {strings.users.deactivate}
                          </button>
                        )}
                      </div>
                    ) : null}
                  </div>
                );
              }}
            />
          </div>
        </section>

        <aside className="order-first rounded-card border border-line bg-card p-3 xl:order-last xl:sticky xl:top-4">
          <h2 className="text-card-title font-bold text-ink">
            {strings.users.addTitle}
          </h2>
          <p className="mt-1 text-small text-muted">
            {strings.users.addHint}
          </p>

          <form onSubmit={addUser} className="mt-2 space-y-2">
            <Field
              label={strings.users.displayName}
              htmlFor="new-user-name"
            >
              <input
                id="new-user-name"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                placeholder={strings.users.displayNamePlaceholder}
                autoComplete="name"
                className={fieldInputClass}
              />
            </Field>
            <Field label={strings.users.email} htmlFor="new-user-email">
              <input
                id="new-user-email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder={strings.users.emailPlaceholder}
                autoComplete="email"
                className={fieldInputClass}
              />
            </Field>
            <Field
              label={strings.users.password}
              htmlFor="new-user-password"
              hint={strings.users.passwordHint}
            >
              <input
                id="new-user-password"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder={strings.users.passwordPlaceholder}
                autoComplete="new-password"
                className={fieldInputClass}
              />
            </Field>
            <Field label={strings.users.role} htmlFor="new-user-role">
              <select
                id="new-user-role"
                value={newRole}
                onChange={(event) =>
                  setNewRole(event.target.value as Role)
                }
                className={fieldInputClass}
              >
                {ROLE_OPTIONS.map((role) => (
                  <option key={role} value={role}>
                    {strings.users.roles[role]}
                  </option>
                ))}
              </select>
            </Field>

            {addError ? (
              <p className="text-small text-danger" role="alert">
                {addError}
              </p>
            ) : null}
            {addSaved ? (
              <p
                className="text-small font-semibold text-primary"
                role="status"
              >
                {addSaved}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={adding}
              className="min-h-save w-full rounded-control bg-primary px-3 text-small font-bold text-white disabled:opacity-60"
            >
              {adding ? strings.users.adding : strings.users.add}
            </button>
          </form>
        </aside>
      </div>
    </div>
  );
}
