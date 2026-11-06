"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useFieldArray, useForm, type FieldPath } from "react-hook-form";
import { PageHeader } from "@/components/ui/page-header";
import type { ItemListItem } from "@/lib/api/types";
import {
  emptyItemForm,
  emptySellingUnit,
  itemToFormValues,
  validateItemForm,
  type ItemFormValues,
} from "@/lib/stock";
import { strings } from "@/lib/strings";

type ItemFormProps = {
  mode: "create" | "edit";
  item?: ItemListItem;
};

type ApiErrorBody = {
  message?: unknown;
  field?: unknown;
  code?: unknown;
};

export function ItemForm({ mode, item }: ItemFormProps) {
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<ItemFormValues>({
    defaultValues: item ? itemToFormValues(item) : emptyItemForm(),
  });
  const { fields, append, remove } = useFieldArray({
    control,
    name: "sellingUnits",
  });

  const isEdit = mode === "edit";
  const backHref = isEdit && item ? `/stock/${item.id}` : "/stock";
  const title = isEdit
    ? strings.stock.editItemPage.title
    : strings.stock.newItem.title;

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    clearErrors();
    const parsed = validateItemForm(values);
    if (!parsed.ok) {
      for (const issue of parsed.issues) {
        setError(issue.path as FieldPath<ItemFormValues>, {
          type: "validate",
          message: issue.message,
        });
      }
      return;
    }

    const path = isEdit && item ? `/api/items/${item.id}` : "/api/items";
    const method = isEdit ? "PATCH" : "POST";

    try {
      const response = await fetch(path, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });

      if (response.status === 401) {
        router.push("/api/session/expired");
        return;
      }

      const body = (await response
        .json()
        .catch(() => null)) as (ItemListItem & ApiErrorBody) | null;

      if (!response.ok) {
        const message =
          typeof body?.message === "string"
            ? body.message
            : strings.stock.itemForm.saveError;
        const field = typeof body?.field === "string" ? body.field : null;

        if (
          body?.code === "base_unit_locked" ||
          field === "baseUnit"
        ) {
          setError("baseUnit", { type: "server", message });
        } else if (field?.startsWith("sellingUnits")) {
          setError(field as FieldPath<ItemFormValues>, {
            type: "server",
            message,
          });
        } else if (field === "name" || field === "reorderLevel") {
          setError(field, { type: "server", message });
        } else {
          setFormError(message);
        }
        return;
      }

      if (!body || typeof body.id !== "string") {
        setFormError(strings.errors.requestFailed);
        return;
      }

      router.push(`/stock/${body.id}`);
    } catch {
      setFormError(strings.errors.backendUnavailable);
    }
  });

  return (
    <div className="space-y-3">
      <PageHeader
        title={title}
        hint={
          isEdit
            ? strings.stock.editItemPage.subtitle
            : strings.stock.newItem.subtitle
        }
        actions={
          <Link
            href={backHref}
            className="inline-flex min-h-control items-center rounded-control border border-line px-3 text-small font-semibold text-muted"
          >
            {isEdit ? strings.stock.backToItem : strings.stock.backToStock}
          </Link>
        }
      />

      <form
        onSubmit={onSubmit}
        noValidate
        className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_18rem] xl:items-start"
      >
        <div className="space-y-3">
        {formError ? (
          <div
            role="alert"
            className="rounded-card border border-danger/30 bg-danger-tint p-3 text-small text-danger"
          >
            {formError}
          </div>
        ) : null}

        <section
          aria-labelledby="item-basics-heading"
          className="rounded-card border border-line bg-card p-3"
        >
          <h2 id="item-basics-heading" className="text-card-title font-bold text-ink">
            {title}
          </h2>

          <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            <div className="md:col-span-2 xl:col-span-3">
              <label
                htmlFor="item-name"
                className="block text-small font-bold text-muted"
              >
                {strings.stock.itemForm.nameLabel}
              </label>
              <input
                id="item-name"
                type="text"
                autoComplete="off"
                placeholder={strings.stock.itemForm.namePlaceholder}
                className="mt-1.5 min-h-control w-full rounded-control border border-line bg-card px-2.5 text-body text-ink"
                aria-invalid={errors.name ? "true" : "false"}
                {...register("name")}
              />
              {errors.name?.message ? (
                <p className="mt-1.5 text-small text-danger">
                  {errors.name.message}
                </p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="item-sku"
                className="block text-small font-bold text-muted"
              >
                {strings.stock.itemForm.skuLabel}
              </label>
              <input
                id="item-sku"
                type="text"
                autoComplete="off"
                placeholder={strings.stock.itemForm.skuPlaceholder}
                className="mt-1.5 min-h-control w-full rounded-control border border-line bg-card px-2.5 text-body text-ink"
                {...register("sku")}
              />
            </div>

            <div>
              <label
                htmlFor="item-base-unit"
                className="block text-small font-bold text-muted"
              >
                {strings.stock.itemForm.baseUnitLabel}
              </label>
              <input
                id="item-base-unit"
                type="text"
                autoComplete="off"
                placeholder={strings.stock.itemForm.baseUnitPlaceholder}
                className="mt-1.5 min-h-control w-full rounded-control border border-line bg-card px-2.5 text-body text-ink"
                aria-invalid={errors.baseUnit ? "true" : "false"}
                {...register("baseUnit")}
              />
              {errors.baseUnit?.message ? (
                <p className="mt-1.5 text-small text-danger">
                  {errors.baseUnit.message}
                </p>
              ) : isEdit ? (
                <p className="mt-1.5 text-small text-muted">
                  {strings.stock.itemForm.baseUnitLockedHint}
                </p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="item-reorder"
                className="block text-small font-bold text-muted"
              >
                {strings.stock.itemForm.reorderLabel}
              </label>
              <input
                id="item-reorder"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                placeholder="0"
                className="mt-1.5 min-h-control w-full rounded-control border border-line bg-card px-2.5 text-body tabular-nums text-ink"
                aria-invalid={errors.reorderLevel ? "true" : "false"}
                {...register("reorderLevel")}
              />
              {errors.reorderLevel?.message ? (
                <p className="mt-1.5 text-small text-danger">
                  {errors.reorderLevel.message}
                </p>
              ) : (
                <p className="mt-1.5 text-small text-muted">
                  {strings.stock.itemForm.reorderHint}
                </p>
              )}
            </div>
          </div>
        </section>

        <section
          aria-labelledby="item-units-heading"
          className="rounded-card border border-line bg-card p-3"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 xl:items-center">
            <div>
              <h2
                id="item-units-heading"
                className="text-card-title font-bold text-ink"
              >
                {strings.stock.itemForm.sellingTitle}
              </h2>
              <p className="mt-1 max-w-prose text-small text-muted">
                {strings.stock.itemForm.sellingHint}
              </p>
            </div>
            <button
              type="button"
              onClick={() => append(emptySellingUnit())}
              className="min-h-control rounded-control border border-primary/30 bg-primary-tint px-3 text-small font-bold text-primary"
            >
              {strings.stock.itemForm.addSellingUnit}
            </button>
          </div>

          {fields.length === 0 ? (
            <p className="mt-3 text-small text-muted">
              {strings.stock.noSellingUnits}
            </p>
          ) : (
            <div className="mt-3">
              <div
                aria-hidden="true"
                className="hidden gap-3 xl:grid xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_4.5rem]"
              >
                <p className="text-small font-bold text-muted">
                  {strings.stock.itemForm.unitNameLabel}
                </p>
                <p className="text-small font-bold text-muted">
                  {strings.stock.itemForm.factorLabel}
                </p>
              </div>
              <div className="mt-3 space-y-2 xl:mt-1.5 xl:space-y-1.5">
                {fields.map((field, index) => (
                  <fieldset
                    key={field.id}
                    className="rounded-control border border-line bg-page/60 p-3 xl:p-2"
                  >
                    <legend className="px-1 text-small font-semibold text-muted xl:sr-only">
                      {strings.stock.itemForm.sellingTitle} {index + 1}
                    </legend>
                    <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-start xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_4.5rem] xl:items-center">
                      <div>
                        <label
                          htmlFor={`selling-unit-name-${field.id}`}
                          className="block text-small font-bold text-muted xl:sr-only"
                        >
                          {strings.stock.itemForm.unitNameLabel}
                        </label>
                        <input
                          id={`selling-unit-name-${field.id}`}
                          type="text"
                          autoComplete="off"
                          placeholder={strings.stock.itemForm.unitNamePlaceholder}
                          className="mt-1.5 min-h-control w-full rounded-control border border-line bg-card px-2.5 text-body text-ink xl:mt-0"
                          aria-invalid={
                            errors.sellingUnits?.[index]?.unitName
                              ? "true"
                              : "false"
                          }
                          {...register(
                            `sellingUnits.${index}.unitName` as const,
                          )}
                        />
                        {errors.sellingUnits?.[index]?.unitName?.message ? (
                          <p className="mt-1.5 text-small text-danger">
                            {errors.sellingUnits[index]?.unitName?.message}
                          </p>
                        ) : null}
                      </div>

                      <div>
                        <label
                          htmlFor={`selling-unit-factor-${field.id}`}
                          className="block text-small font-bold text-muted xl:sr-only"
                        >
                          {strings.stock.itemForm.factorLabel}
                        </label>
                        <input
                          id={`selling-unit-factor-${field.id}`}
                          type="text"
                          inputMode="decimal"
                          autoComplete="off"
                          placeholder={strings.stock.itemForm.factorPlaceholder}
                          className="mt-1.5 min-h-control w-full rounded-control border border-line bg-card px-2.5 text-body tabular-nums text-ink xl:mt-0"
                          aria-invalid={
                            errors.sellingUnits?.[index]?.factorToBase
                              ? "true"
                              : "false"
                          }
                          {...register(
                            `sellingUnits.${index}.factorToBase` as const,
                          )}
                        />
                        {errors.sellingUnits?.[index]?.factorToBase?.message ? (
                          <p className="mt-1.5 text-small text-danger">
                            {errors.sellingUnits[index]?.factorToBase?.message}
                          </p>
                        ) : (
                          <p className="mt-1.5 text-small text-muted xl:hidden">
                            {strings.stock.itemForm.factorHint}
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => remove(index)}
                        className="min-h-control rounded-control border border-line px-3 text-small font-semibold text-muted sm:mt-6 xl:mt-0"
                      >
                        {strings.stock.itemForm.removeSellingUnit}
                      </button>
                    </div>
                  </fieldset>
                ))}
              </div>
            </div>
          )}
        </section>
        </div>

        <aside className="rounded-card border border-line bg-card p-3 xl:sticky xl:top-4">
          <h2 className="text-card-title font-bold text-ink">{title}</h2>
          <button
            type="submit"
            disabled={isSubmitting}
            className="mt-2 flex min-h-save w-full items-center justify-center rounded-control bg-primary px-4 text-small font-bold text-white disabled:opacity-60"
          >
            {isSubmitting
              ? strings.stock.itemForm.saving
              : strings.stock.itemForm.save}
          </button>
          <Link
            href={backHref}
            className="mt-2 flex min-h-control w-full items-center justify-center rounded-control border border-line px-3 text-small font-semibold text-muted"
          >
            {isEdit ? strings.stock.backToItem : strings.stock.backToStock}
          </Link>
        </aside>
      </form>
    </div>
  );
}
