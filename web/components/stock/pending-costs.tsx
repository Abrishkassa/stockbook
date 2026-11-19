"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { Field, fieldInputClass } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import type { PendingCostRow } from "@/lib/api/types";
import { addisToday, formatAddisDate } from "@/lib/dates";
import {
  pendingCostInputs,
  savePendingCosts,
  type PendingCostValues,
} from "@/lib/pending-costs";
import { formatQuantity } from "@/lib/quantity";
import { strings } from "@/lib/strings";

type PendingCostsProps = {
  rows: PendingCostRow[];
};

type ApiErrorBody = {
  message?: unknown;
};

const costInputClass =
  "min-h-control-compact w-full min-w-[6rem] rounded-rail border border-field bg-card px-1.5 text-right text-small tabular-nums text-ink disabled:bg-page";

export function PendingCosts({ rows: initialRows }: PendingCostsProps) {
  const router = useRouter();
  const [rows, setRows] = useState(initialRows);
  const [values, setValues] = useState<PendingCostValues>(() =>
    pendingCostInputs(initialRows),
  );
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    if (!needle) return rows;
    return rows.filter((row) =>
      [row.itemName, row.supplierName, row.documentRef]
        .filter(Boolean)
        .some((value) => value!.toLocaleLowerCase().includes(needle)),
    );
  }, [query, rows]);

  const hasValues = rows.some(
    (row) => (values[row.id] ?? "").trim() !== "",
  );

  function setValue(rowId: string, value: string) {
    setValues((current) => ({ ...current, [rowId]: value }));
  }

  async function save(row: PendingCostRow, cost: number, unit: string) {
    const response = await fetch(`/api/stock/movements/${row.id}/cost`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ unitCost: cost, unit }),
    });

    if (response.status === 401) {
      router.push("/api/session/expired");
      throw new Error(strings.errors.authenticationRequired);
    }

    const body = (await response
      .json()
      .catch(() => null)) as ApiErrorBody | null;

    if (!response.ok) {
      throw new Error(
        typeof body?.message === "string"
          ? body.message
          : strings.pendingCosts.saveError,
      );
    }
  }

  async function saveAll() {
    setNotice(null);
    setError(null);
    if (!hasValues) {
      setError(strings.pendingCosts.nothingToSave);
      return;
    }

    setSaving(true);
    try {
      const result = await savePendingCosts(rows, values, save);
      const savedIds = new Set(result.saved.map((row) => row.id));
      const failedErrors: Record<string, string> = {};

      for (const failure of result.failed) {
        failedErrors[failure.row.id] = failure.message;
      }

      setRowErrors(failedErrors);
      setRows((current) =>
        current.filter((row) => !savedIds.has(row.id)),
      );
      setValues((current) => {
        const next = { ...current };
        for (const row of result.saved) delete next[row.id];
        return next;
      });

      if (result.failed.length > 0) {
        setError(
          strings.pendingCosts.partial(
            result.saved.length,
            result.failed.length,
          ),
        );
      } else {
        setNotice(strings.pendingCosts.saved(result.saved.length));
      }
    } finally {
      setSaving(false);
    }
  }

  const columns: DataTableColumn<PendingCostRow>[] = [
    {
      key: "product",
      header: strings.pendingCosts.columns.product,
      cell: (row) => (
        <span
          className="block max-w-[18rem] truncate font-semibold text-ink"
          title={row.itemName ?? ""}
        >
          {row.itemName ?? strings.pendingCosts.columns.product}
        </span>
      ),
      className: "max-w-[18rem]",
    },
    {
      key: "quantity",
      header: strings.pendingCosts.columns.quantity,
      numeric: true,
      cell: (row) => (
        <span className="font-semibold tabular-nums text-ink">
          {formatQuantity(row.quantity)}{" "}
          <span className="text-small font-normal text-muted">
            {row.unit ?? row.baseUnit ?? ""}
          </span>
        </span>
      ),
    },
    {
      key: "supplier",
      header: strings.pendingCosts.columns.supplier,
      cell: (row) => (
        <span
          className="block max-w-[12rem] truncate text-small text-muted"
          title={row.supplierName ?? ""}
        >
          {row.supplierName ?? "—"}
        </span>
      ),
    },
    {
      key: "reference",
      header: strings.pendingCosts.columns.reference,
      cell: (row) => (
        <span
          className="block max-w-[10rem] truncate text-small text-muted"
          title={row.documentRef ?? ""}
        >
          {row.documentRef ?? "—"}
        </span>
      ),
    },
    {
      key: "date",
      header: strings.pendingCosts.columns.date,
      cell: (row) => (
        <span className="text-small text-muted">
          {formatAddisDate(addisToday(new Date(row.occurredAt)))}
        </span>
      ),
    },
    {
      key: "cost",
      header: strings.pendingCosts.columns.cost,
      numeric: true,
      cell: (row) => {
        const rowError = rowErrors[row.id];
        const unit = row.unit ?? row.baseUnit ?? "";
        const value = values[row.id] ?? "";

        return (
          <div className="min-w-[7rem] text-left">
            <input
              type="text"
              inputMode="decimal"
              autoComplete="off"
              aria-label={`${strings.pendingCosts.costLabel}: ${
                row.itemName ?? ""
              }`}
              aria-invalid={rowError ? "true" : "false"}
              placeholder={strings.pendingCosts.costPlaceholder}
              value={value}
              disabled={saving}
              onChange={(event) => setValue(row.id, event.target.value)}
              className={`${costInputClass} ${
                rowError ? "border-danger" : "border-field"
              }`}
            />
            <p className="mt-0.5 text-right text-small text-muted">
              {unit ? `/ ${unit}` : ""}
            </p>
            {rowError ? (
              <p className="mt-0.5 max-w-[12rem] whitespace-normal text-right text-small font-semibold text-danger">
                {rowError}
              </p>
            ) : null}
          </div>
        );
      },
      className: "min-w-[8rem]",
    },
  ];

  return (
    <div className="space-y-3">
      <PageHeader
        title={strings.pendingCosts.title}
        hint={strings.pendingCosts.subtitle}
        actions={
          <button
            type="button"
            disabled={saving || !hasValues}
            onClick={() => void saveAll()}
            aria-busy={saving}
            className="inline-flex min-h-save items-center rounded-control bg-primary px-3 text-small font-bold text-white disabled:opacity-50"
          >
            {saving ? strings.pendingCosts.saving : strings.pendingCosts.save}
          </button>
        }
      />

      <p className="rounded-control border border-warning-bg bg-warning-bg px-3 py-2 text-small font-semibold text-warning-text">
        {strings.pendingCosts.banner}
      </p>

      <Field
        label={strings.pendingCosts.searchLabel}
        htmlFor="pending-cost-search"
        className="min-h-filter-strip rounded-card border border-line bg-card px-3 py-1.5"
      >
        <input
          id="pending-cost-search"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={strings.pendingCosts.searchPlaceholder}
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

      {error ? (
        <p
          className="rounded-control border border-danger/30 bg-danger-tint px-3 py-2 text-small font-semibold text-danger"
          role="alert"
        >
          {error}
        </p>
      ) : null}

      {rows.length === 0 ? (
        <section className="rounded-card border border-line bg-card p-3">
          <h2 className="text-card-title font-bold text-ink">
            {strings.pendingCosts.emptyTitle}
          </h2>
          <p className="mt-1 text-small text-muted">
            {strings.pendingCosts.emptyBody}
          </p>
        </section>
      ) : filtered.length === 0 ? (
        <section className="rounded-card border border-line bg-card p-3">
          <h2 className="text-card-title font-bold text-ink">
            {strings.pendingCosts.emptyTitle}
          </h2>
          <p className="mt-1 text-small text-muted">
            {strings.pendingCosts.noMatches}
          </p>
        </section>
      ) : (
        <DataTable
          label={strings.pendingCosts.title}
          columns={columns}
          rows={filtered}
          rowKey={(row) => row.id}
          resetKey={query}
          mobileRow={(row) => {
            const rowError = rowErrors[row.id];
            const unit = row.unit ?? row.baseUnit ?? "";
            return (
              <div className="space-y-1.5 px-3 py-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-small font-bold text-ink">
                      {row.itemName ?? strings.pendingCosts.columns.product}
                    </p>
                    <p className="truncate text-small text-muted">
                      {formatQuantity(row.quantity)} {unit}
                      {row.supplierName ? ` · ${row.supplierName}` : ""}
                    </p>
                    <p className="truncate text-small text-muted">
                      {formatAddisDate(addisToday(new Date(row.occurredAt)))}
                      {row.documentRef ? ` · ${row.documentRef}` : ""}
                    </p>
                  </div>
                </div>
                <div>
                  <label
                    htmlFor={`mobile-cost-${row.id}`}
                    className="text-small font-bold text-muted"
                  >
                    {strings.pendingCosts.costLabel}{" "}
                    {unit ? `/ ${unit}` : ""}
                  </label>
                  <input
                    id={`mobile-cost-${row.id}`}
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    value={values[row.id] ?? ""}
                    disabled={saving}
                    onChange={(event) => setValue(row.id, event.target.value)}
                    className={`${costInputClass} ${
                      rowError ? "border-danger" : "border-field"
                    }`}
                  />
                  {rowError ? (
                    <p className="mt-0.5 text-small font-semibold text-danger">
                      {rowError}
                    </p>
                  ) : null}
                </div>
              </div>
            );
          }}
        />
      )}
    </div>
  );
}
