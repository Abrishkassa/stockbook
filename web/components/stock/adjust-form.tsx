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
  buildAdjustPreview,
  emptyAdjustForm,
  stockUnits,
  validateAdjustValues,
  type AdjustFormValues,
} from "@/lib/stock";
import { fmt } from "@/lib/i18n";
import { useStrings } from "@/lib/i18n/client";
import { localizedErrorMessage } from "@/lib/i18n/errors";

type AdjustFormProps = {
  items: ItemListItem[];
  initialItemId?: string;
};

type ApiErrorBody = {
  code?: unknown;
  message?: unknown;
  field?: unknown;
};

export function AdjustForm({ items, initialItemId }: AdjustFormProps) {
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
  } = useForm<AdjustFormValues>({
    defaultValues: emptyAdjustForm(initial),
  });

  const itemId = useWatch({ control, name: "itemId" }) ?? "";
  const itemQuery = useWatch({ control, name: "itemQuery" }) ?? "";
  const direction = useWatch({ control, name: "direction" }) ?? "add";
  const quantity = useWatch({ control, name: "quantity" }) ?? "";
  const unit = useWatch({ control, name: "unit" }) ?? "";
  const item = items.find((candidate) => candidate.id === itemId);
  const units = stockUnits(item);
  const preview = buildAdjustPreview(item, quantity, unit, direction);

  const itemOptions: SearchOption[] = useMemo(
    () =>
      items.map((candidate) => ({
        id: candidate.id,
        label: candidate.name,
        meta: [
          candidate.sku,
          `${formatQuantity(candidate.balance)} ${candidate.baseUnit}`,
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

    const parsed = validateAdjustValues(values, items, strings);
    if (!parsed.ok) {
      for (const issue of parsed.issues) {
        setError(issue.path as FieldPath<AdjustFormValues>, {
          type: "validate",
          message: issue.message,
        });
      }
      return;
    }

    try {
      const response = await fetch("/api/stock/adjust", {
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
            : strings.stock.adjust.saveError,
        );
        const field = typeof body?.field === "string" ? body.field : null;

        if (
          field === "itemId" ||
          field === "unit" ||
          field === "quantity" ||
          field === "reason"
        ) {
          setError(field, { type: "server", message });
        } else {
          setFormError(message);
        }
        return;
      }

      const adjustedItem = items.find(
        (candidate) => candidate.id === parsed.data.itemId,
      );
      setSaved(
        fmt(strings.stock.adjust.saved, {
          name: adjustedItem?.name ?? strings.stock.title,
        }),
      );
      setIdempotencyKey(createIdempotencyKey());
      setValue("quantity", "");
      setValue("reason", "");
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
          {strings.stock.adjust.eyebrow}
        </p>
        <h1 className="mt-1 text-page-title font-bold text-ink">
          {strings.stock.adjust.title}
        </h1>
        <p className="mt-2 max-w-prose text-muted">
          {strings.stock.adjust.subtitle}
        </p>
      </header>

      {items.length === 0 ? (
        <div
          className="rounded-card border border-warning-text/30 bg-warning-bg p-4 text-warning-text"
          role="status"
        >
          <p className="font-semibold">{strings.stock.adjust.noItems}</p>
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
              inputId="adjust-item"
              label={strings.stock.adjust.itemLabel}
              placeholder={strings.stock.adjust.itemPlaceholder}
              query={itemQuery}
              onQueryChange={handleQueryChange}
              options={itemOptions}
              selectedId={itemId}
              onSelect={handleSelect}
              emptyText={strings.stock.adjust.itemEmpty}
              error={errors.itemId?.message}
              disabled={items.length === 0}
            />

            {item ? (
              <p className="mt-3 text-small text-muted">
                {strings.stock.detail.balanceLabel}:{" "}
                {formatQuantity(item.balance)} {item.baseUnit}
              </p>
            ) : null}

            <fieldset className="mt-4">
              <legend className="block text-small font-semibold text-ink">
                {strings.stock.adjust.directionLabel}
              </legend>
              <div className="mt-2 grid grid-cols-2 gap-2 rounded-control bg-page p-1">
                {[
                  { value: "add" as const, label: strings.stock.adjust.add },
                  {
                    value: "remove" as const,
                    label: strings.stock.adjust.remove,
                  },
                ].map((option) => (
                  <label key={option.value} className="relative">
                    <input
                      type="radio"
                      value={option.value}
                      className="peer sr-only"
                      {...register("direction")}
                    />
                    <span className="flex min-h-touch cursor-pointer items-center justify-center rounded-control border border-transparent text-body font-bold text-muted peer-checked:border-line peer-checked:bg-card peer-checked:text-primary peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-primary peer-focus-visible:outline-offset-2">
                      {option.label}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="adjust-quantity"
                  className="block text-small font-semibold text-ink"
                >
                  {strings.stock.adjust.quantityLabel}
                </label>
                <input
                  id="adjust-quantity"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder={strings.stock.adjust.quantityPlaceholder}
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
                  htmlFor="adjust-unit"
                  className="block text-small font-semibold text-ink"
                >
                  {strings.stock.adjust.unitLabel}
                </label>
                <select
                  id="adjust-unit"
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

            <div className="mt-4">
              <label
                htmlFor="adjust-reason"
                className="block text-small font-semibold text-ink"
              >
                {strings.stock.adjust.reasonLabel}
              </label>
              <textarea
                id="adjust-reason"
                rows={3}
                autoComplete="off"
                placeholder={strings.stock.adjust.reasonPlaceholder}
                className="mt-1.5 w-full rounded-control border border-line bg-card px-3 py-2.5 text-body text-ink"
                aria-invalid={errors.reason ? "true" : "false"}
                {...register("reason")}
              />
              {errors.reason?.message ? (
                <p className="mt-1.5 text-small text-danger">
                  {errors.reason.message}
                </p>
              ) : null}
            </div>
          </section>
        </div>

        <aside className="rounded-card border border-line bg-card p-4 md:p-5">
          <p className="text-small font-semibold text-muted">
            {strings.stock.adjust.directionLabel}
          </p>
          {preview && item ? (
            <>
              <p className="mt-2 text-body font-semibold text-ink">
                {fmt(strings.stock.adjust.preview, {
                  now: formatQuantityMilli(preview.nowMilli),
                  after: formatQuantityMilli(preview.afterMilli),
                  unit: item.baseUnit,
                })}
              </p>
              {preview.afterMilli < 0n ? (
                <p
                  className="mt-2 rounded-control bg-warning-bg p-3 text-small font-semibold text-warning-text"
                  role="status"
                >
                  {strings.stock.adjust.negative}
                </p>
              ) : null}
            </>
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
              ? strings.stock.adjust.saving
              : strings.stock.adjust.save}
          </button>
        </aside>
      </form>
    </div>
  );
}
