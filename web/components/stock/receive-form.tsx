"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useForm, useWatch, type FieldPath } from "react-hook-form";
import { SearchPicker, type SearchOption } from "@/components/sale/search-picker";
import type { ItemListItem } from "@/lib/api/types";
import {
  createIdempotencyKey,
  IDEMPOTENCY_HEADER,
} from "@/lib/idempotency";
import { formatQuantity } from "@/lib/quantity";
import { formatQuantityMilli } from "@/lib/sale-math";
import {
  buildReceivePreview,
  emptyReceiveForm,
  stockUnits,
  validateReceiveValues,
  type ReceiveFormValues,
} from "@/lib/stock";
import { fmt } from "@/lib/i18n";
import { useStrings } from "@/lib/i18n/client";
import { localizedErrorMessage } from "@/lib/i18n/errors";

type ReceiveFormProps = {
  items: ItemListItem[];
  initialItemId?: string;
  canSetCost: boolean;
};

type ApiErrorBody = {
  message?: unknown;
  field?: unknown;
  code?: unknown;
};

export function ReceiveForm({
  items,
  initialItemId,
  canSetCost,
}: ReceiveFormProps) {
  const strings = useStrings();
  const router = useRouter();
  const initial = items.find((item) => item.id === initialItemId);
  const [idempotencyKey, setIdempotencyKey] = useState(createIdempotencyKey);
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const {
    register,
    control,
    handleSubmit,
    setValue,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<ReceiveFormValues>({
    defaultValues: emptyReceiveForm(initial),
  });

  const itemId = useWatch({ control, name: "itemId" }) ?? "";
  const itemQuery = useWatch({ control, name: "itemQuery" }) ?? "";
  const quantity = useWatch({ control, name: "quantity" }) ?? "";
  const unit = useWatch({ control, name: "unit" }) ?? "";
  const item = items.find((candidate) => candidate.id === itemId);
  const units = stockUnits(item);
  const preview = buildReceivePreview(item, quantity, unit);

  const itemOptions: SearchOption[] = useMemo(
    () =>
      items.map((candidate) => ({
        id: candidate.id,
        label: candidate.name,
        meta: [
          candidate.sku,
          fmt(strings.sale.inStock, {
            quantity: formatQuantity(candidate.balance),
            unit: candidate.baseUnit,
          }),
        ]
          .filter(Boolean)
          .join(" · "),
      })),
    [items],
  );

  function handleQueryChange(value: string) {
    setValue("itemQuery", value, { shouldDirty: true });
    if (value !== item?.name) {
      setValue("itemId", "", { shouldDirty: true });
      setValue("unit", "", { shouldDirty: true });
      clearErrors(["itemId", "unit"]);
    }
  }

  function handleSelect(option: SearchOption) {
    const selected = items.find((candidate) => candidate.id === option.id);
    if (!selected) return;
    setValue("itemId", selected.id, {
      shouldDirty: true,
      shouldValidate: true,
    });
    setValue("itemQuery", selected.name, { shouldDirty: true });
    setValue("unit", selected.baseUnit, {
      shouldDirty: true,
      shouldValidate: true,
    });
    clearErrors(["itemId", "unit"]);
  }

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    setSaved(null);
    clearErrors();

    const parsed = validateReceiveValues(values, items, strings);
    if (!parsed.ok) {
      for (const issue of parsed.issues) {
        setError(issue.path as FieldPath<ReceiveFormValues>, {
          type: "validate",
          message: issue.message,
        });
      }
      return;
    }

    try {
      const response = await fetch("/api/stock/receive", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          [IDEMPOTENCY_HEADER]: idempotencyKey,
        },
        body: JSON.stringify(parsed.data),
      });

      if (response.status === 401) {
        router.push("/api/session/expired");
        return;
      }

      if (!response.ok) {
        const body = (await response
          .json()
          .catch(() => null)) as ApiErrorBody | null;
        const message = localizedErrorMessage(
          strings,
          typeof body?.code === "string" ? body.code : null,
          typeof body?.message === "string"
            ? body.message
            : strings.stock.receive.saveError,
        );
        const field = typeof body?.field === "string" ? body.field : null;

        if (
          field === "itemId" ||
          field === "unit" ||
          field === "quantity" ||
          field === "supplierName" ||
          field === "documentRef" ||
          field === "unitCost"
        ) {
          setError(field, { type: "server", message });
        } else {
          setFormError(message);
        }
        return;
      }

      const receivedItem = items.find(
        (candidate) => candidate.id === parsed.data.itemId,
      );
      setSaved(
        fmt(strings.stock.receive.saved, {
          name: receivedItem?.name ?? strings.stock.title,
        }),
      );
      setIdempotencyKey(createIdempotencyKey());
      setValue("quantity", "");
      setValue("documentRef", "");
      setValue("unitCost", "");
      setValue("note", "");
      router.refresh();
    } catch {
      setFormError(strings.errors.backendUnavailable);
    }
  });

  return (
    <div className="space-y-5">
      <header>
        <Link
          href="/stock"
          className="text-small font-semibold text-primary underline-offset-2 hover:underline"
        >
          {strings.stock.backToStock}
        </Link>
        <p className="mt-3 text-small font-semibold text-primary">
          {strings.stock.receive.eyebrow}
        </p>
        <h1 className="mt-1 text-page-title font-bold text-ink">
          {strings.stock.receive.title}
        </h1>
        <p className="mt-2 max-w-prose text-muted">
          {strings.stock.receive.subtitle}
        </p>
      </header>

      {items.length === 0 ? (
        <div
          className="rounded-card border border-warning-text/30 bg-warning-bg p-4 text-warning-text"
          role="status"
        >
          <p className="font-semibold">{strings.stock.receive.noItems}</p>
          <Link
            href="/stock/new"
            className="mt-3 inline-flex min-h-touch items-center rounded-control bg-primary px-4 text-body font-bold text-white"
          >
            {strings.stock.addItem}
          </Link>
        </div>
      ) : null}

      {saved ? (
        <div
          className="rounded-card border border-primary/30 bg-primary-tint p-4 text-primary"
          role="status"
        >
          {saved}
        </div>
      ) : null}

      {formError ? (
        <div
          className="rounded-card border border-danger/30 bg-danger-tint p-4 text-danger"
          role="alert"
        >
          {formError}
        </div>
      ) : null}

      <form
        onSubmit={onSubmit}
        noValidate
        className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start"
      >
        <div className="space-y-4">
          <section className="rounded-card border border-line bg-card p-4 md:p-5">
            <SearchPicker
              inputId="receive-item"
              label={strings.stock.receive.itemLabel}
              placeholder={strings.stock.receive.itemPlaceholder}
              query={itemQuery}
              onQueryChange={handleQueryChange}
              options={itemOptions}
              selectedId={itemId}
              onSelect={handleSelect}
              emptyText={strings.stock.receive.itemEmpty}
              error={errors.itemId?.message}
              disabled={items.length === 0}
            />

            {item ? (
              <p className="mt-3 text-small text-muted">
                {strings.stock.detail.balanceLabel}:{" "}
                {formatQuantity(item.balance)} {item.baseUnit}
              </p>
            ) : null}

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="receive-quantity"
                  className="block text-small font-semibold text-ink"
                >
                  {strings.stock.receive.quantityLabel}
                </label>
                <input
                  id="receive-quantity"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder={strings.stock.receive.quantityPlaceholder}
                  className="mt-1.5 h-12 w-full rounded-control border border-line bg-card px-3 text-body tabular-nums text-ink"
                  aria-invalid={errors.quantity ? "true" : "false"}
                  {...register("quantity")}
                />
                {errors.quantity?.message ? (
                  <p className="mt-1.5 text-small text-danger">
                    {errors.quantity.message}
                  </p>
                ) : null}
              </div>

              <div>
                <label
                  htmlFor="receive-unit"
                  className="block text-small font-semibold text-ink"
                >
                  {strings.stock.receive.unitLabel}
                </label>
                <select
                  id="receive-unit"
                  className="mt-1.5 h-12 w-full rounded-control border border-line bg-card px-3 text-body text-ink"
                  aria-invalid={errors.unit ? "true" : "false"}
                  {...register("unit")}
                >
                  {units.map((unitName) => (
                    <option key={unitName} value={unitName}>
                      {unitName}
                    </option>
                  ))}
                </select>
                {errors.unit?.message ? (
                  <p className="mt-1.5 text-small text-danger">
                    {errors.unit.message}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="receive-supplier"
                  className="block text-small font-semibold text-ink"
                >
                  {strings.stock.receive.supplierLabel}
                </label>
                <input
                  id="receive-supplier"
                  type="text"
                  autoComplete="off"
                  maxLength={200}
                  placeholder={strings.stock.receive.supplierPlaceholder}
                  className="mt-1.5 h-12 w-full rounded-control border border-line bg-card px-3 text-body text-ink"
                  aria-invalid={errors.supplierName ? "true" : "false"}
                  {...register("supplierName")}
                />
                {errors.supplierName?.message ? (
                  <p className="mt-1.5 text-small text-danger">
                    {errors.supplierName.message}
                  </p>
                ) : null}
              </div>

              <div>
                <label
                  htmlFor="receive-document-ref"
                  className="block text-small font-semibold text-ink"
                >
                  {strings.stock.receive.documentRefLabel}
                </label>
                <input
                  id="receive-document-ref"
                  type="text"
                  autoComplete="off"
                  maxLength={100}
                  placeholder={strings.stock.receive.documentRefPlaceholder}
                  className="mt-1.5 h-12 w-full rounded-control border border-line bg-card px-3 text-body text-ink"
                  aria-invalid={errors.documentRef ? "true" : "false"}
                  {...register("documentRef")}
                />
                {errors.documentRef?.message ? (
                  <p className="mt-1.5 text-small text-danger">
                    {errors.documentRef.message}
                  </p>
                ) : null}
              </div>
            </div>

            {canSetCost ? (
              <div className="mt-4">
                <label
                  htmlFor="receive-unit-cost"
                  className="block text-small font-semibold text-ink"
                >
                  {strings.stock.receive.unitCostLabel}
                </label>
                <input
                  id="receive-unit-cost"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder={strings.stock.receive.unitCostPlaceholder}
                  className="mt-1.5 h-12 w-full rounded-control border border-line bg-card px-3 text-body tabular-nums text-ink"
                  aria-invalid={errors.unitCost ? "true" : "false"}
                  {...register("unitCost")}
                />
                {errors.unitCost?.message ? (
                  <p className="mt-1.5 text-small text-danger">
                    {errors.unitCost.message}
                  </p>
                ) : (
                  <p className="mt-1.5 text-small text-muted">
                    {strings.stock.receive.unitCostHint}
                  </p>
                )}
              </div>
            ) : null}

            <div className="mt-4">
              <label
                htmlFor="receive-note"
                className="block text-small font-semibold text-ink"
              >
                {strings.stock.receive.noteLabel}
              </label>
              <textarea
                id="receive-note"
                rows={3}
                autoComplete="off"
                placeholder={strings.stock.receive.notePlaceholder}
                className="mt-1.5 w-full rounded-control border border-line bg-card px-3 py-2.5 text-body text-ink"
                {...register("note")}
              />
            </div>
          </section>
        </div>

        <aside className="rounded-card border border-line bg-card p-4 md:p-5">
          <p className="text-small font-semibold text-muted">
            {strings.stock.detail.balanceLabel}
          </p>
          {preview && item ? (
            <p className="mt-2 text-body font-semibold text-ink">
              {fmt(strings.stock.adjust.preview, {
                now: formatQuantityMilli(preview.nowMilli),
                after: formatQuantityMilli(preview.afterMilli),
                unit: item.baseUnit,
              })}
            </p>
          ) : (
            <p className="mt-2 text-small text-muted">
              {strings.stock.adjust.previewPending}
            </p>
          )}

          <button
            type="submit"
            disabled={isSubmitting || items.length === 0}
            className="mt-4 flex min-h-touch w-full items-center justify-center rounded-control bg-primary px-4 text-body font-bold text-white disabled:opacity-60"
          >
            {isSubmitting
              ? strings.stock.receive.saving
              : strings.stock.receive.save}
          </button>
        </aside>
      </form>
    </div>
  );
}
