"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { StatusPill } from "@/components/status-pill";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { Field, fieldInputClass } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import type { BulkPriceResult, Role } from "@/lib/api/types";
import { formatAddisDateTime } from "@/lib/dates";
import { marginInfo } from "@/lib/margin";
import {
  applyBulkResult,
  bulkRequestFor,
  previewBulkPrices,
  priceColumnsForRole,
  priceIsValid,
  type BulkPriceMode,
  type PriceRow,
} from "@/lib/prices";
import { canEditPrices } from "@/lib/roles";
import { formatScaled, parseUnitPrice } from "@/lib/sale-math";
import { strings } from "@/lib/strings";

type PriceListProps = {
  rows: PriceRow[];
  role: Role;
};

type ApiErrorBody = {
  message?: unknown;
};

function priceText(price: number | null): string | null {
  if (price === null) return null;
  const scaled = parseUnitPrice(String(price));
  return scaled === null
    ? null
    : `${formatScaled(scaled, 4)} ${strings.currency}`;
}

function priceInput(price: number | null): string {
  if (price === null) return "";
  const scaled = parseUnitPrice(String(price));
  return scaled === null ? String(price) : formatScaled(scaled, 4);
}

function samePrice(left: number | null, right: string): boolean {
  if (left === null) return false;
  const leftScaled = parseUnitPrice(String(left));
  const rightScaled = parseUnitPrice(right);
  return leftScaled !== null && rightScaled !== null && leftScaled === rightScaled;
}

const marginToneClass: Record<string, string> = {
  normal: "text-primary",
  warning: "text-warning-text",
  danger: "text-danger",
};

export function PriceList({ rows: initialRows, role }: PriceListProps) {
  const router = useRouter();
  const canEdit = canEditPrices(role);
  const visibleColumns = useMemo(() => priceColumnsForRole(role), [role]);
  const [rows, setRows] = useState(initialRows);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [savingKeys, setSavingKeys] = useState<ReadonlySet<string>>(new Set());
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkMode, setBulkMode] = useState<BulkPriceMode>("set");
  const [bulkInput, setBulkInput] = useState("");
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [bulkApplying, setBulkApplying] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    if (!needle) return rows;
    return rows.filter(
      (row) =>
        row.name.toLocaleLowerCase().includes(needle) ||
        row.unitName.toLocaleLowerCase().includes(needle),
    );
  }, [query, rows]);

  const preview = useMemo(
    () => previewBulkPrices(rows, selected, bulkMode, bulkInput),
    [bulkInput, bulkMode, rows, selected],
  );

  const visibleKeys = filtered.map((row) => row.key);
  const allVisibleSelected =
    visibleKeys.length > 0 && visibleKeys.every((key) => selected.has(key));

  function toggleRow(key: string, checked: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(key);
      else next.delete(key);
      return next;
    });
  }

  function toggleVisible(checked: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      for (const key of visibleKeys) {
        if (checked) next.add(key);
        else next.delete(key);
      }
      return next;
    });
  }

  function beginEdit(row: PriceRow) {
    setEditingKey(row.key);
    setDrafts((current) => ({
      ...current,
      [row.key]: current[row.key] ?? priceInput(row.price),
    }));
    setRowErrors((current) => ({ ...current, [row.key]: "" }));
  }

  async function saveRow(row: PriceRow) {
    const raw = drafts[row.key] ?? priceInput(row.price);
    if (raw.trim() === "") {
      setRowErrors((current) => ({
        ...current,
        [row.key]: strings.prices.invalidPrice,
      }));
      return;
    }
    if (!priceIsValid(raw)) {
      setRowErrors((current) => ({
        ...current,
        [row.key]: strings.prices.invalidPrice,
      }));
      return;
    }
    if (samePrice(row.price, raw)) {
      setEditingKey(null);
      setDrafts((current) => {
        const next = { ...current };
        delete next[row.key];
        return next;
      });
      return;
    }

    setSavingKeys((current) => new Set(current).add(row.key));
    setRowErrors((current) => ({ ...current, [row.key]: "" }));

    try {
      const response = await fetch(`/api/prices/${row.itemId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prices: [{ unitName: row.unitName, price: Number(raw) }],
        }),
      });

      if (response.status === 401) {
        router.push("/api/session/expired");
        return;
      }

      const body = (await response
        .json()
        .catch(() => null)) as (ApiErrorBody & {
        prices?: { unitName: string; price: number }[];
      }) | null;

      if (!response.ok) {
        setRowErrors((current) => ({
          ...current,
          [row.key]:
            typeof body?.message === "string"
              ? body.message
              : strings.prices.saveError,
        }));
        return;
      }

      const saved = body?.prices?.find(
        (price) => price.unitName === row.unitName,
      );
      if (!saved) {
        setRowErrors((current) => ({
          ...current,
          [row.key]: strings.prices.saveError,
        }));
        return;
      }

      setRows((current) =>
        current.map((candidate) =>
          candidate.key === row.key
            ? {
                ...candidate,
                price: saved.price,
                updatedAt: new Date().toISOString(),
              }
            : candidate,
        ),
      );
      setEditingKey(null);
      setDrafts((current) => {
        const next = { ...current };
        delete next[row.key];
        return next;
      });
      setNotice(null);
    } catch {
      setRowErrors((current) => ({
        ...current,
        [row.key]: strings.prices.saveError,
      }));
    } finally {
      setSavingKeys((current) => {
        const next = new Set(current);
        next.delete(row.key);
        return next;
      });
    }
  }

  function cancelEdit(row: PriceRow) {
    setEditingKey(null);
    setDrafts((current) => {
      const next = { ...current };
      delete next[row.key];
      return next;
    });
    setRowErrors((current) => ({ ...current, [row.key]: "" }));
  }

  async function applyBulk() {
    setBulkError(null);
    if (preview.length === 0) return;

    setBulkApplying(true);
    try {
      const response = await fetch("/api/prices/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          bulkRequestFor(preview, bulkMode, bulkInput),
        ),
      });

      if (response.status === 401) {
        router.push("/api/session/expired");
        return;
      }

      const body = (await response
        .json()
        .catch(() => null)) as (BulkPriceResult & ApiErrorBody) | null;

      if (!response.ok || !body || !Array.isArray(body.prices)) {
        setBulkError(
          typeof body?.message === "string"
            ? body.message
            : strings.prices.bulkError,
        );
        return;
      }

      setRows((current) => applyBulkResult([...current], body));
      setSelected(new Set());
      setBulkOpen(false);
      setBulkInput("");
      setBulkMode("set");
      setNotice(strings.prices.applied(body.updated));
    } catch {
      setBulkError(strings.prices.bulkError);
    } finally {
      setBulkApplying(false);
    }
  }

  const columns: DataTableColumn<PriceRow>[] = [];

  if (canEdit) {
    columns.push({
      key: "select",
      header: (
        <input
          type="checkbox"
          aria-label={strings.prices.selectRow}
          checked={allVisibleSelected}
          onChange={(event) => toggleVisible(event.target.checked)}
          className="size-4 accent-primary"
        />
      ),
      cell: (row) => (
        <input
          type="checkbox"
          aria-label={`${strings.prices.selectRow}: ${row.name} ${row.unitName}`}
          checked={selected.has(row.key)}
          onChange={(event) => toggleRow(row.key, event.target.checked)}
          className="size-4 accent-primary"
        />
      ),
      width: "2.5rem",
    });
  }

  columns.push({
    key: "product",
    header: strings.prices.columns.product,
    cell: (row) => (
      <Link
        href={`/stock/${row.itemId}`}
        className="block max-w-[20rem] truncate font-semibold text-primary underline-offset-2 hover:underline"
        title={row.name}
      >
        {row.name}
      </Link>
    ),
    className: "max-w-[20rem]",
  });

  if (visibleColumns.includes("unit")) {
    columns.push({
      key: "unit",
      header: strings.prices.columns.unit,
      cell: (row) => (
        <span className="font-semibold text-ink">{row.unitName}</span>
      ),
    });
  }

  columns.push({
    key: "price",
    header: strings.prices.columns.price,
    numeric: !canEdit,
    cell: (row) => {
      const text = priceText(row.price);
      if (!canEdit) {
        return text ? (
          <span className="font-semibold tabular-nums text-ink">{text}</span>
        ) : (
          <StatusPill tone="warning">{strings.prices.noPrice}</StatusPill>
        );
      }

      const error = rowErrors[row.key];
      const saving = savingKeys.has(row.key);

      if (editingKey !== row.key) {
        return (
          <button
            type="button"
            onClick={() => beginEdit(row)}
            className="inline-flex min-h-control-compact min-w-[6rem] items-center justify-end rounded-rail px-1 text-right hover:bg-page"
            title={strings.prices.save}
          >
            {text ? (
              <span className="font-semibold tabular-nums text-ink">
                {text}
              </span>
            ) : (
              <StatusPill tone="warning">{strings.prices.noPrice}</StatusPill>
            )}
          </button>
        );
      }

      return (
        <div className="min-w-[7rem] text-left">
          <input
            type="text"
            inputMode="decimal"
            autoFocus
            aria-label={`${strings.prices.columns.price}: ${row.name} ${row.unitName}`}
            aria-invalid={error ? "true" : "false"}
            value={drafts[row.key] ?? ""}
            disabled={saving}
            onChange={(event) =>
              setDrafts((current) => ({
                ...current,
                [row.key]: event.target.value,
              }))
            }
            onBlur={() => void saveRow(row)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                event.currentTarget.blur();
              }
              if (event.key === "Escape") {
                event.preventDefault();
                cancelEdit(row);
              }
            }}
            className={`min-h-control-compact w-full rounded-rail border bg-card px-1.5 text-right text-small tabular-nums text-ink ${
              error ? "border-danger" : "border-field"
            }`}
          />
          {error ? (
            <p className="mt-0.5 whitespace-normal text-small font-semibold text-danger">
              {error}
            </p>
          ) : saving ? (
            <p className="mt-0.5 text-small text-muted">
              {strings.prices.saving}
            </p>
          ) : null}
        </div>
      );
    },
    className: "min-w-[8rem]",
  });

  if (visibleColumns.includes("averageCost")) {
    columns.push({
      key: "averageCost",
      header: strings.prices.columns.averageCost,
      numeric: true,
      cell: (row) =>
        row.averageCostPerUnit === null ? (
          <span className="text-muted" title={strings.prices.noCostNote}>
            {strings.prices.noCost}
          </span>
        ) : (
          <span className="tabular-nums text-ink">
            {formatScaled(
              parseUnitPrice(row.averageCostPerUnit) ?? 0n,
              4,
            )}{" "}
            <span className="text-small text-muted">{strings.currency}</span>
          </span>
        ),
    });
  }

  if (visibleColumns.includes("margin")) {
    columns.push({
      key: "margin",
      header: strings.prices.columns.margin,
      numeric: true,
      cell: (row) => {
        const info = marginInfo(row.averageCostPerUnit, row.price);
        if (!info) {
          return (
            <span className="text-muted" title={strings.prices.noCostNote}>
              {strings.prices.noCost}
            </span>
          );
        }
        return (
          <span
            className={`font-bold ${marginToneClass[info.tone] ?? ""}`}
            title={`${strings.prices.detailMargin} ${info.text}`}
          >
            {info.text}
          </span>
        );
      },
    });
  }

  if (visibleColumns.includes("lastCost")) {
    columns.push({
      key: "lastCost",
      header: strings.prices.columns.lastCost,
      numeric: true,
      cell: (row) =>
        row.lastCostPerUnit === null ? (
          <span className="text-muted">{strings.prices.noCost}</span>
        ) : (
          <span className="tabular-nums text-ink">
            {formatScaled(
              parseUnitPrice(row.lastCostPerUnit) ?? 0n,
              4,
            )}{" "}
            <span className="text-small text-muted">{strings.currency}</span>
          </span>
        ),
    });
  }

  if (visibleColumns.includes("updated")) {
    columns.push({
      key: "updated",
      header: strings.prices.columns.updated,
      cell: (row) =>
        row.updatedAt ? (
          <span className="text-small text-muted">
            {formatAddisDateTime(row.updatedAt)}
          </span>
        ) : (
          <span className="text-small text-muted">{strings.prices.never}</span>
        ),
    });
  }

  return (
    <div className="space-y-3">
      <PageHeader
        title={strings.prices.title}
        hint={strings.prices.subtitle}
        actions={
          canEdit ? (
            <button
              type="button"
              disabled={selected.size === 0}
              onClick={() => {
                setBulkError(null);
                setBulkOpen(true);
              }}
              className="inline-flex min-h-save items-center rounded-control bg-primary px-3 text-small font-bold text-white disabled:opacity-50"
            >
              {strings.prices.changePrices}
            </button>
          ) : null
        }
      />

      <Field
        label={strings.prices.searchLabel}
        htmlFor="price-search"
        className="min-h-filter-strip rounded-card border border-line bg-card px-3 py-1.5"
      >
        <input
          id="price-search"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={strings.prices.searchPlaceholder}
          className={`${fieldInputClass} min-h-control-compact`}
        />
      </Field>

      {notice ? (
        <p
          className="rounded-control border border-primary/30 bg-primary-tint px-3 py-2 text-small font-semibold text-primary"
          role="status"
        >
          {notice}
        </p>
      ) : null}

      {canEdit && selected.size > 0 ? (
        <p className="text-small font-semibold text-muted">
          {strings.prices.selected(selected.size)}
        </p>
      ) : null}

      {canEdit && bulkOpen ? (
        <section
          aria-label={strings.prices.bulkTitle}
          className="rounded-card border border-line bg-card p-2"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-card-title font-bold text-ink">
              {strings.prices.bulkTitle}
            </h2>
            <button
              type="button"
              onClick={() => {
                setBulkOpen(false);
                setBulkError(null);
              }}
              className="min-h-control-compact rounded-control px-2 text-small font-semibold text-muted hover:bg-page"
            >
              {strings.prices.cancel}
            </button>
          </div>

          <div className="mt-2 grid gap-2 md:grid-cols-[auto_12rem_minmax(0,1fr)]">
            <fieldset className="min-w-0">
              <legend className="text-small font-bold text-muted">
                {strings.prices.preview}
              </legend>
              <div className="mt-1 flex flex-wrap gap-3">
                <label className="inline-flex min-h-control-compact items-center gap-1.5 text-small font-semibold text-ink">
                  <input
                    type="radio"
                    name="bulk-mode"
                    checked={bulkMode === "set"}
                    onChange={() => setBulkMode("set")}
                    className="size-4 accent-primary"
                  />
                  {strings.prices.modeSet}
                </label>
                <label className="inline-flex min-h-control-compact items-center gap-1.5 text-small font-semibold text-ink">
                  <input
                    type="radio"
                    name="bulk-mode"
                    checked={bulkMode === "percent"}
                    onChange={() => setBulkMode("percent")}
                    className="size-4 accent-primary"
                  />
                  {strings.prices.modePercent}
                </label>
              </div>
            </fieldset>

            <Field
              label={
                bulkMode === "set"
                  ? strings.prices.setPriceLabel
                  : strings.prices.percentLabel
              }
              htmlFor="bulk-value"
              hint={
                bulkMode === "percent"
                  ? strings.prices.percentHint
                  : undefined
              }
            >
              <input
                id="bulk-value"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={bulkInput}
                onChange={(event) => setBulkInput(event.target.value)}
                placeholder={bulkMode === "set" ? "0.00" : "0"}
                className={`${fieldInputClass} min-h-control-compact`}
              />
            </Field>

            <div className="min-w-0">
              <p className="text-small font-bold text-muted">
                {strings.prices.previewTitle}
              </p>
              {preview.length === 0 ? (
                <p className="mt-1 text-small text-muted">
                  {strings.prices.previewEmpty}
                </p>
              ) : (
                <ul className="no-scrollbar mt-1 max-h-24 overflow-y-auto text-small">
                  {preview.map((row) => (
                    <li
                      key={row.key}
                      className="flex items-baseline justify-between gap-2 border-b border-row py-0.5 last:border-0"
                    >
                      <span className="min-w-0 truncate text-ink">
                        {row.name} · {row.unitName}
                      </span>
                      <span className="shrink-0 tabular-nums text-muted">
                        {row.oldPrice === null ? "—" : priceText(row.oldPrice)}{" "}
                        →{" "}
                        <span className="font-bold text-ink">
                          {priceText(row.newPrice)}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {bulkError ? (
            <p className="mt-1 text-small font-semibold text-danger" role="alert">
              {bulkError}
            </p>
          ) : null}

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2">
            <p className="text-small font-semibold text-muted">
              {strings.prices.affectedRows(preview.length)}
            </p>
            <button
              type="button"
              disabled={preview.length === 0 || bulkApplying}
              onClick={() => void applyBulk()}
              className="inline-flex min-h-save items-center rounded-control bg-primary px-3 text-small font-bold text-white disabled:opacity-50"
            >
              {bulkApplying ? strings.prices.applying : strings.prices.apply}
            </button>
          </div>
        </section>
      ) : null}

      {rows.length === 0 ? (
        <section className="rounded-card border border-line bg-card p-3">
          <h2 className="text-card-title font-bold text-ink">
            {strings.prices.noPricesTitle}
          </h2>
          <p className="mt-1 text-small text-muted">
            {strings.prices.noPricesBody}
          </p>
        </section>
      ) : filtered.length === 0 ? (
        <section className="rounded-card border border-line bg-card p-3">
          <h2 className="text-card-title font-bold text-ink">
            {strings.prices.emptyTitle}
          </h2>
          <p className="mt-1 text-small text-muted">
            {strings.prices.emptyBody}
          </p>
        </section>
      ) : (
        <DataTable
          label={strings.prices.title}
          columns={columns}
          rows={filtered}
          rowKey={(row) => row.key}
          resetKey={query}
          mobileRow={(row) => {
            const text = priceText(row.price);
            const error = rowErrors[row.key];
            const saving = savingKeys.has(row.key);
            return (
              <div className="space-y-1 px-3 py-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link
                      href={`/stock/${row.itemId}`}
                      className="block truncate text-small font-bold text-primary"
                    >
                      {row.name}
                    </Link>
                    <div className="flex items-center gap-2 text-small text-muted">
                      {canEdit ? (
                        <input
                          type="checkbox"
                          aria-label={`${strings.prices.selectRow}: ${row.name} ${row.unitName}`}
                          checked={selected.has(row.key)}
                          onChange={(event) =>
                            toggleRow(row.key, event.target.checked)
                          }
                          className="size-4 accent-primary"
                        />
                      ) : null}
                      <span>{row.unitName}</span>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    {text ? (
                      <p className="text-small font-bold tabular-nums text-ink">
                        {text}
                      </p>
                    ) : (
                      <StatusPill tone="warning">
                        {strings.prices.noPrice}
                      </StatusPill>
                    )}
                  </div>
                </div>
                {canEdit && editingKey === row.key ? (
                  <div>
                    <input
                      type="text"
                      inputMode="decimal"
                      autoFocus
                      aria-label={`${strings.prices.columns.price}: ${row.name} ${row.unitName}`}
                      aria-invalid={error ? "true" : "false"}
                      value={drafts[row.key] ?? ""}
                      disabled={saving}
                      onChange={(event) =>
                        setDrafts((current) => ({
                          ...current,
                          [row.key]: event.target.value,
                        }))
                      }
                      onBlur={() => void saveRow(row)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          event.currentTarget.blur();
                        }
                        if (event.key === "Escape") {
                          event.preventDefault();
                          cancelEdit(row);
                        }
                      }}
                      className={`min-h-control-compact w-full rounded-rail border bg-card px-2 text-right text-small tabular-nums text-ink ${
                        error ? "border-danger" : "border-field"
                      }`}
                    />
                    {error ? (
                      <p className="mt-0.5 text-small font-semibold text-danger">
                        {error}
                      </p>
                    ) : saving ? (
                      <p className="mt-0.5 text-small text-muted">
                        {strings.prices.saving}
                      </p>
                    ) : null}
                  </div>
                ) : canEdit ? (
                  <button
                    type="button"
                    onClick={() => beginEdit(row)}
                    className="min-h-control-compact text-small font-semibold text-primary"
                  >
                    {strings.prices.save}
                  </button>
                ) : null}
              </div>
            );
          }}
        />
      )}

      {!canEdit ? (
        <p className="text-small text-muted">{strings.prices.readOnlyNote}</p>
      ) : null}
    </div>
  );
}
