"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useForm, useWatch, type FieldPath } from "react-hook-form";
import { SearchPicker, type SearchOption } from "@/components/sale/search-picker";
import { PageHeader } from "@/components/ui/page-header";
import type { ItemListItem } from "@/lib/api/types";
import {
  createIdempotencyKey,
  IDEMPOTENCY_HEADER,
} from "@/lib/idempotency";
import { formatQuantity } from "@/lib/quantity";
import { formatQuantityMilli } from "@/lib/sale-math";
import {
  adjustStockLimit,
  buildAdjustPreview,
  emptyAdjustForm,
  stockUnits,
  validateAdjustValues,
  type AdjustFormValues,
} from "@/lib/stock";
import { insufficientStockDetails } from "@/lib/sale";
import { strings } from "@/lib/strings";

type AdjustFormProps = {
  items: ItemListItem[];
  initialItemId?: string;
};

type ApiErrorBody = {
  code?: unknown;
  message?: unknown;
  field?: unknown;
  details?: unknown;
};

export function AdjustForm({ items, initialItemId }: AdjustFormProps) {
  const router = useRouter();
  const initial = items.find((item) => item.id === initialItemId);
  const [idempotencyKey, setIdempotencyKey] = useState(createIdempotencyKey);
  const [formError, setFormError] = useState<string | null>(null);
  const [serverLimit, setServerLimit] = useState<string | null>(null);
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
  const stockLimit = adjustStockLimit(item, quantity, unit, direction);

  function clearServerLimit() {
    // New input makes an earlier server balance stale.
    setServerLimit(null);
    clearErrors("quantity");
  }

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
    clearServerLimit();
    setValue("itemQuery", value, { shouldDirty: true });
    if (value !== item?.name) {
      setValue("itemId", "", { shouldDirty: true });
      setValue("unit", "", { shouldDirty: true });
      clearErrors(["itemId", "unit"]);
    }
  }

  function handleSelect(option: SearchOption) {
    clearServerLimit();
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

    const parsed = validateAdjustValues(values, items);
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

        if (
          response.status === 409 &&
          body?.code === "insufficient_stock"
        ) {
          const detail = insufficientStockDetails(body.details)?.[0];
          if (detail) {
            const limit = strings.stock.adjust.onlyAvailable(
              formatQuantity(detail.available),
              detail.baseUnit,
            );
            setServerLimit(limit);
            setError("quantity", { type: "server", message: limit });
          } else {
            setFormError(strings.stock.adjust.saveError);
          }
          router.refresh();
          return;
        }

        const message =
          typeof body?.message === "string"
            ? body.message
            : strings.stock.adjust.saveError;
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
        strings.stock.adjust.saved(adjustedItem?.name ?? strings.stock.title),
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
    <div className="space-y-3">
      <PageHeader
        title={strings.stock.adjust.title}
        hint={strings.stock.adjust.subtitle}
        actions={
          <Link
            href="/stock"
            className="inline-flex min-h-control items-center rounded-control border border-line px-3 text-small font-semibold text-muted"
          >
            {strings.stock.backToStock}
          </Link>
        }
      />

      {items.length === 0 ? (
        <div
          className="rounded-card border border-warning-text/30 bg-warning-bg p-3 text-warning-text"
          role="status"
        >
          <p className="font-semibold">{strings.stock.adjust.noItems}</p>
          <Link
            href="/stock/new"
            className="mt-2 inline-flex min-h-save items-center rounded-control bg-primary px-3 text-small font-bold text-white"
          >
            {strings.stock.addItem}
          </Link>
        </div>
      ) : null}

      {saved ? (
        <div
          className="rounded-card border border-primary/30 bg-primary-tint p-3 text-small text-primary"
          role="status"
        >
          {saved}
        </div>
      ) : null}

      {formError ? (
        <div
          className="rounded-card border border-danger/30 bg-danger-tint p-3 text-small text-danger"
          role="alert"
        >
          {formError}
        </div>
      ) : null}

      <form
        onSubmit={onSubmit}
        noValidate
        className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start"
      >
        <div className="space-y-3">
          <section className="rounded-card border border-line bg-card p-3">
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
              compact
            />

            {item ? (
              <p className="mt-2 text-small text-muted">
                {strings.stock.detail.balanceLabel}:{" "}
                {formatQuantity(item.balance)} {item.baseUnit}
              </p>
            ) : null}

            <fieldset className="mt-3">
              <legend className="block text-small font-bold text-muted">
                {strings.stock.adjust.directionLabel}
              </legend>
              <div className="mt-1.5 grid grid-cols-2 gap-2 rounded-control bg-page p-1">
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
                      {...register("direction", {
                        onChange: clearServerLimit,
                      })}
                    />
                    <span className="flex min-h-touch cursor-pointer items-center justify-center rounded-control border border-transparent text-small font-bold text-muted peer-checked:border-line peer-checked:bg-card peer-checked:text-primary peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-primary peer-focus-visible:outline-offset-2 xl:min-h-segment">
                      {option.label}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="adjust-quantity"
                  className="block text-small font-bold text-muted"
                >
                  {strings.stock.adjust.quantityLabel}
                </label>
                <input
                  id="adjust-quantity"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder={strings.stock.adjust.quantityPlaceholder}
                  className="mt-1.5 min-h-control w-full rounded-control border border-line bg-card px-2.5 text-body tabular-nums text-ink"
                  aria-invalid={errors.quantity ? "true" : "false"}
                  {...register("quantity", {
                    onChange: clearServerLimit,
                  })}
                />
                {errors.quantity?.message || stockLimit ? (
                  <p className="mt-1.5 text-small text-danger" role="alert">
                    {errors.quantity?.message ?? stockLimit?.message}
                  </p>
                ) : null}
              </div>

              <div>
                <label
                  htmlFor="adjust-unit"
                  className="block text-small font-bold text-muted"
                >
                  {strings.stock.adjust.unitLabel}
                </label>
                <select
                  id="adjust-unit"
                  className="mt-1.5 min-h-control w-full rounded-control border border-line bg-card px-2.5 text-body text-ink"
                  aria-invalid={errors.unit ? "true" : "false"}
                  {...register("unit", {
                    onChange: clearServerLimit,
                  })}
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

            <div className="mt-3">
              <label
                htmlFor="adjust-reason"
                className="block text-small font-bold text-muted"
              >
                {strings.stock.adjust.reasonLabel}
              </label>
              <textarea
                id="adjust-reason"
                rows={2}
                autoComplete="off"
                placeholder={strings.stock.adjust.reasonPlaceholder}
                className="mt-1.5 min-h-control w-full rounded-control border border-line bg-card px-2.5 py-1.5 text-body text-ink"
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

        <aside className="rounded-card border border-line bg-card p-3">
          <p className="text-small font-semibold text-muted">
            {strings.stock.adjust.directionLabel}
          </p>
          {preview && item ? (
            <>
              <p className="mt-2 text-body font-semibold text-ink">
                {strings.stock.adjust.preview(
                  formatQuantityMilli(preview.nowMilli),
                  formatQuantityMilli(preview.afterMilli),
                  item.baseUnit,
                )}
              </p>
              {stockLimit ? (
                <p
                  className="mt-2 rounded-control bg-danger-tint p-3 text-small font-semibold text-danger"
                  role="alert"
                >
                  {stockLimit.message}
                </p>
              ) : serverLimit ? (
                <p
                  className="mt-2 rounded-control bg-danger-tint p-3 text-small font-semibold text-danger"
                  role="alert"
                >
                  {serverLimit}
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
            disabled={
              isSubmitting ||
              items.length === 0 ||
              Boolean(stockLimit) ||
              Boolean(serverLimit)
            }
            className="mt-3 flex min-h-save w-full items-center justify-center rounded-control bg-primary px-4 text-small font-bold text-white disabled:opacity-60"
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
