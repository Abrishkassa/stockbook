"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import type { Role, UserSummary } from "@/lib/api/types";
import { ROLES } from "@/lib/roles";
import { fmt } from "@/lib/i18n";
import { useStrings } from "@/lib/i18n/client";
import { localizedErrorMessage } from "@/lib/i18n/errors";
import { StatusPill } from "@/components/status-pill";

type UserManagerProps = {
  users: UserSummary[];
  currentUserId: string;
};

type ErrorBody = { code?: unknown; message?: unknown };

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

export function UserManager({ users, currentUserId }: UserManagerProps) {
  const strings = useStrings();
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
  const [feedback, setFeedback] = useState<Record<string, Feedback>>({});
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [resetId, setResetId] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState("");

  function setUserFeedback(
    id: string,
    tone: Feedback["tone"],
    message: string,
  ) {
    setFeedback((current) => ({ ...current, [id]: { tone, message } }));
  }

  function clearUserFeedback(id: string) {
    setFeedback((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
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
          localizedErrorMessage(
            strings,
            typeof body?.code === "string" ? body.code : null,
            typeof body?.message === "string"
              ? body.message
              : strings.users.addError,
          ),
        );
        return;
      }

      const created = (await response.json()) as UserSummary;
      setAddSaved(
        fmt(strings.users.addSaved, { name: created.displayName }),
      );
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
    clearUserFeedback(user.id);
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
        setUserFeedback(
          user.id,
          "error",
          localizedErrorMessage(
            strings,
            typeof body?.code === "string" ? body.code : null,
            typeof body?.message === "string"
              ? body.message
              : strings.users.roleError,
          ),
        );
        return;
      }

      setUserFeedback(
        user.id,
        "success",
        fmt(strings.users.roleSaved, { name: user.displayName }),
      );
      router.refresh();
    } catch {
      setUserFeedback(user.id, "error", strings.errors.backendUnavailable);
    } finally {
      setBusyId(null);
    }
  }

  async function deactivate(user: UserSummary) {
    if (busyId) return;

    setBusyId(user.id);
    clearUserFeedback(user.id);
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
        setUserFeedback(
          user.id,
          "error",
          localizedErrorMessage(
            strings,
            typeof body?.code === "string" ? body.code : null,
            typeof body?.message === "string"
              ? body.message
              : strings.users.deactivateError,
          ),
        );
        return;
      }

      setConfirmingId(null);
      setUserFeedback(
        user.id,
        "success",
        fmt(strings.users.deactivated, { name: user.displayName }),
      );
      router.refresh();
    } catch {
      setUserFeedback(user.id, "error", strings.errors.backendUnavailable);
    } finally {
      setBusyId(null);
    }
  }

  async function resetPassword(user: UserSummary) {
    if (busyId || !newPassword) return;

    setBusyId(user.id);
    clearUserFeedback(user.id);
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
        setUserFeedback(
          user.id,
          "error",
          localizedErrorMessage(
            strings,
            typeof body?.code === "string" ? body.code : null,
            typeof body?.message === "string"
              ? body.message
              : strings.users.resetError,
          ),
        );
        return;
      }

      setResetId(null);
      setNewPassword("");
      setUserFeedback(
        user.id,
        "success",
        fmt(strings.users.resetSaved, { name: user.displayName }),
      );
      router.refresh();
    } catch {
      setUserFeedback(user.id, "error", strings.errors.backendUnavailable);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      <header>
        <p className="text-small font-semibold text-primary">
          {strings.users.eyebrow}
        </p>
        <h1 className="mt-1 text-page-title font-bold text-ink">
          {strings.users.title}
        </h1>
        <p className="mt-2 max-w-prose text-muted">
          {strings.users.subtitle}
        </p>
      </header>

      <section className="rounded-card border border-line bg-card p-4 md:p-5">
        <h2 className="text-body font-bold text-ink">
          {strings.users.addTitle}
        </h2>
        <p className="mt-1 text-small text-muted">{strings.users.addHint}</p>

        <form onSubmit={addUser} className="mt-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="new-user-name"
                className="block text-small font-semibold text-ink"
              >
                {strings.users.displayName}
              </label>
              <input
                id="new-user-name"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                placeholder={strings.users.displayNamePlaceholder}
                autoComplete="name"
                className="mt-1.5 h-12 w-full rounded-control border border-line bg-card px-3 text-body text-ink"
              />
            </div>
            <div>
              <label
                htmlFor="new-user-email"
                className="block text-small font-semibold text-ink"
              >
                {strings.users.email}
              </label>
              <input
                id="new-user-email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder={strings.users.emailPlaceholder}
                autoComplete="email"
                className="mt-1.5 h-12 w-full rounded-control border border-line bg-card px-3 text-body text-ink"
              />
            </div>
            <div>
              <label
                htmlFor="new-user-password"
                className="block text-small font-semibold text-ink"
              >
                {strings.users.password}
              </label>
              <input
                id="new-user-password"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder={strings.users.passwordPlaceholder}
                autoComplete="new-password"
                className="mt-1.5 h-12 w-full rounded-control border border-line bg-card px-3 text-body text-ink"
              />
              <p className="mt-1.5 text-small text-muted">
                {strings.users.passwordHint}
              </p>
            </div>
            <div>
              <label
                htmlFor="new-user-role"
                className="block text-small font-semibold text-ink"
              >
                {strings.users.role}
              </label>
              <select
                id="new-user-role"
                value={newRole}
                onChange={(event) =>
                  setNewRole(event.target.value as Role)
                }
                className="mt-1.5 h-12 w-full rounded-control border border-line bg-card px-3 text-body text-ink"
              >
                {ROLE_OPTIONS.map((role) => (
                  <option key={role} value={role}>
                    {strings.users.roles[role]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {addError ? (
            <p className="text-small text-danger" role="alert">
              {addError}
            </p>
          ) : null}
          {addSaved ? (
            <p className="text-small font-semibold text-primary" role="status">
              {addSaved}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={adding}
            className="min-h-touch rounded-control bg-primary px-4 text-body font-bold text-white disabled:opacity-60"
          >
            {adding ? strings.users.adding : strings.users.add}
          </button>
        </form>
      </section>

      <section className="rounded-card border border-line bg-card p-4 md:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-body font-bold text-ink">
            {strings.users.listTitle}
          </h2>
          <p className="text-small font-semibold text-muted">
            {strings.users.count(users.length)}
          </p>
        </div>

        {users.length === 0 ? (
          <div className="mt-4">
            <h3 className="font-bold text-ink">{strings.users.emptyTitle}</h3>
            <p className="mt-1 text-muted">{strings.users.emptyBody}</p>
          </div>
        ) : (
          <ul className="mt-2 divide-y divide-row">
            {users.map((user) => {
              const isSelf = user.id === currentUserId;
              const rowFeedback = feedback[user.id];
              const selectedRole =
                roleDrafts[user.id] ?? user.role ?? "";

              return (
                <li key={user.id} className="py-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="break-words font-bold text-ink">
                          {user.displayName}
                        </p>
                        {isSelf ? (
                          <StatusPill tone="success">
                            {strings.users.you}
                          </StatusPill>
                        ) : null}
                        {!user.isActive ? (
                          <StatusPill tone="neutral">
                            {strings.users.inactive}
                          </StatusPill>
                        ) : null}
                      </div>
                      <p className="mt-1 break-all text-small text-muted">
                        {user.email ?? "—"}
                      </p>
                    </div>

                    {user.isActive ? (
                      <div className="flex flex-wrap items-end gap-2">
                        <div>
                          <label
                            htmlFor={`role-${user.id}`}
                            className="block text-small font-semibold text-muted"
                          >
                            {strings.users.role}
                          </label>
                          <select
                            id={`role-${user.id}`}
                            value={selectedRole}
                            disabled={isSelf || busyId === user.id}
                            onChange={(event) =>
                              setRoleDrafts((current) => ({
                                ...current,
                                [user.id]: event.target.value,
                              }))
                            }
                            className="mt-1 h-12 min-w-40 rounded-control border border-line bg-card px-3 text-body text-ink disabled:opacity-60"
                          >
                            {ROLE_OPTIONS.map((role) => (
                              <option key={role} value={role}>
                                {strings.users.roles[role]}
                              </option>
                            ))}
                          </select>
                        </div>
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
                          {busyId === user.id
                            ? strings.users.savingRole
                            : strings.users.saveRole}
                        </button>
                        {isSelf ? (
                          <p className="w-full text-small text-muted">
                            {strings.users.selfRoleHint}
                          </p>
                        ) : null}
                      </div>
                    ) : (
                      <p className="text-small font-semibold text-muted">
                        {user.role
                          ? strings.users.roles[user.role]
                          : "—"}
                      </p>
                    )}
                  </div>

                  {user.isActive ? (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setResetId(resetId === user.id ? null : user.id);
                          setNewPassword("");
                          clearUserFeedback(user.id);
                        }}
                        disabled={busyId === user.id}
                        className="min-h-touch rounded-control border border-line px-3 text-small font-bold text-primary disabled:opacity-50"
                      >
                        {strings.users.reset}
                      </button>

                      {isSelf ? (
                        <p className="text-small text-muted">
                          {strings.users.selfDeactivateHint}
                        </p>
                      ) : confirmingId === user.id ? (
                        <div className="flex flex-wrap items-center gap-2 rounded-control border border-danger/30 bg-danger-tint p-2">
                          <p className="text-small text-danger">
                            {strings.users.deactivateHint}
                          </p>
                          <button
                            type="button"
                            disabled={busyId === user.id}
                            onClick={() => void deactivate(user)}
                            className="min-h-touch rounded-control bg-danger px-3 text-small font-bold text-white disabled:opacity-60"
                          >
                            {busyId === user.id
                              ? strings.users.deactivating
                              : strings.users.deactivateConfirm}
                          </button>
                          <button
                            type="button"
                            disabled={busyId === user.id}
                            onClick={() => setConfirmingId(null)}
                            className="min-h-touch rounded-control border border-line bg-card px-3 text-small font-semibold text-muted disabled:opacity-60"
                          >
                            {strings.users.deactivateCancel}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmingId(user.id);
                            setResetId(null);
                            clearUserFeedback(user.id);
                          }}
                          disabled={busyId === user.id}
                          className="min-h-touch rounded-control border border-danger/40 px-3 text-small font-bold text-danger disabled:opacity-50"
                        >
                          {strings.users.deactivate}
                        </button>
                      )}
                    </div>
                  ) : null}

                  {resetId === user.id ? (
                    <div className="mt-3 rounded-control border border-line bg-page/60 p-3">
                      <h3 className="font-bold text-ink">
                        {strings.users.resetTitle}
                      </h3>
                      <p className="mt-1 text-small text-muted">
                        {strings.users.resetHint}
                      </p>
                      <label
                        htmlFor={`reset-${user.id}`}
                        className="mt-3 block text-small font-semibold text-ink"
                      >
                        {strings.users.newPassword}
                      </label>
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        <input
                          id={`reset-${user.id}`}
                          type="password"
                          value={newPassword}
                          onChange={(event) =>
                            setNewPassword(event.target.value)
                          }
                          autoComplete="new-password"
                          className="h-12 min-w-56 flex-1 rounded-control border border-line bg-card px-3 text-body text-ink"
                        />
                        <button
                          type="button"
                          disabled={
                            busyId === user.id || !newPassword
                          }
                          onClick={() => void resetPassword(user)}
                          className="min-h-touch rounded-control bg-primary px-3 text-small font-bold text-white disabled:opacity-60"
                        >
                          {busyId === user.id
                            ? strings.users.resetting
                            : strings.users.resetSubmit}
                        </button>
                        <button
                          type="button"
                          disabled={busyId === user.id}
                          onClick={() => {
                            setResetId(null);
                            setNewPassword("");
                          }}
                          className="min-h-touch rounded-control border border-line px-3 text-small font-semibold text-muted disabled:opacity-60"
                        >
                          {strings.users.cancel}
                        </button>
                      </div>
                      <p className="mt-1.5 text-small text-muted">
                        {strings.users.passwordHint}
                      </p>
                    </div>
                  ) : null}

                  {rowFeedback ? (
                    <p
                      className={`mt-2 text-small ${
                        rowFeedback.tone === "error"
                          ? "text-danger"
                          : "font-semibold text-primary"
                      }`}
                      role={
                        rowFeedback.tone === "error" ? "alert" : "status"
                      }
                    >
                      {rowFeedback.message}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
