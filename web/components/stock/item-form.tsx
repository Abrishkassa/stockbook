"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useFieldArray, useForm, type FieldPath } from "react-hook-form";
import type { ItemListItem } from "@/lib/api/types";
import {
  emptyItemForm,
  emptySellingUnit,
  itemToFormValues,
  validateItemForm,
  type ItemFormValues,
} from "@/lib/stock";
import { useStrings } from "@/lib/i18n/client";
import { localizedErrorMessage } from "@/lib/i18n/errors";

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
  const strings = useStrings();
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
    const parsed = validateItemForm(values, strings);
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
        const message = localizedErrorMessage(
          strings,
          typeof body?.code === "string" ? body.code : null,
          typeof body?.message === "string"
            ? body.message
            : strings.stock.itemForm.saveError,
        );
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
    <div className="space-y-5">
      <header>
        <Link
          href={backHref}
          className="text-small font-semibold text-primary underline-offset-2 hover:underline"
        >
          {isEdit ? strings.stock.backToItem : strings.stock.backToStock}
        </Link>
        <p className="mt-3 text-small font-semibold text-primary">
          {isEdit
            ? strings.stock.editItemPage.eyebrow
            : strings.stock.newItem.eyebrow}
        </p>
        <h1 className="mt-1 text-page-title font-bold text-ink">{title}</h1>
        <p className="mt-2 max-w-prose text-muted">
          {isEdit
            ? strings.stock.editItemPage.subtitle
            : strings.stock.newItem.subtitle}
        </p>
      </header>

      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {formError ? (
          <div
            role="alert"
            className="rounded-card border border-danger/30 bg-danger-tint p-4 text-danger"
          >
            {formError}
          </div>
        ) : null}

        <section
          aria-labelledby="item-basics-heading"
          className="rounded-card border border-line bg-card p-4 md:p-5"
        >
          <h2 id="item-basics-heading" className="text-body font-bold text-ink">
            {title}
          </h2>

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div className="md:col-span-2">
              <label
                htmlFor="item-name"
                className="block text-small font-semibold text-ink"
              >
                {strings.stock.itemForm.nameLabel}
              </label>
              <input
                id="item-name"
                type="text"
                autoComplete="off"
                placeholder={strings.stock.itemForm.namePlaceholder}
                className="mt-1.5 h-12 w-full rounded-control border border-line bg-card px-3 text-body text-ink"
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
                className="block text-small font-semibold text-ink"
              >
                {strings.stock.itemForm.skuLabel}
              </label>
              <input
                id="item-sku"
                type="text"
                autoComplete="off"
                placeholder={strings.stock.itemForm.skuPlaceholder}
                className="mt-1.5 h-12 w-full rounded-control border border-line bg-card px-3 text-body text-ink"
                {...register("sku")}
              />
            </div>

            <div>
              <label
                htmlFor="item-base-unit"
                className="block text-small font-semibold text-ink"
              >
                {strings.stock.itemForm.baseUnitLabel}
              </label>
              <input
                id="item-base-unit"
                type="text"
                autoComplete="off"
                placeholder={strings.stock.itemForm.baseUnitPlaceholder}
                className="mt-1.5 h-12 w-full rounded-control border border-line bg-card px-3 text-body text-ink"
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
                className="block text-small font-semibold text-ink"
              >
                {strings.stock.itemForm.reorderLabel}
              </label>
              <input
                id="item-reorder"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                placeholder="0"
                className="mt-1.5 h-12 w-full rounded-control border border-line bg-card px-3 text-body tabular-nums text-ink"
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
          className="rounded-card border border-line bg-card p-4 md:p-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2
                id="item-units-heading"
                className="text-body font-bold text-ink"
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
              className="min-h-touch rounded-control border border-primary/30 bg-primary-tint px-3 text-small font-bold text-primary"
            >
              {strings.stock.itemForm.addSellingUnit}
            </button>
          </div>

          {fields.length === 0 ? (
            <p className="mt-4 text-small text-muted">
              {strings.stock.noSellingUnits}
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {fields.map((field, index) => (
                <fieldset
                  key={field.id}
                  className="rounded-control border border-line bg-page/60 p-3"
                >
                  <legend className="px-1 text-small font-semibold text-muted">
                    {strings.stock.itemForm.sellingTitle} {index + 1}
                  </legend>
                  <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-start">
                    <div>
                      <label
                        htmlFor={`selling-unit-name-${field.id}`}
                        className="block text-small font-semibold text-ink"
                      >
                        {strings.stock.itemForm.unitNameLabel}
                      </label>
                      <input
                        id={`selling-unit-name-${field.id}`}
                        type="text"
                        autoComplete="off"
                        placeholder={strings.stock.itemForm.unitNamePlaceholder}
                        className="mt-1.5 h-12 w-full rounded-control border border-line bg-card px-3 text-body text-ink"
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
                        className="block text-small font-semibold text-ink"
                      >
                        {strings.stock.itemForm.factorLabel}
                      </label>
                      <input
                        id={`selling-unit-factor-${field.id}`}
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        placeholder={strings.stock.itemForm.factorPlaceholder}
                        className="mt-1.5 h-12 w-full rounded-control border border-line bg-card px-3 text-body tabular-nums text-ink"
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
                        <p className="mt-1.5 text-small text-muted">
                          {strings.stock.itemForm.factorHint}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => remove(index)}
                      className="min-h-touch rounded-control border border-line px-3 text-small font-semibold text-muted sm:mt-6"
                    >
                      {strings.stock.itemForm.removeSellingUnit}
                    </button>
                  </div>
                </fieldset>
              ))}
            </div>
          )}
        </section>

        <div className="flex flex-wrap items-center justify-end gap-2">
          <Link
            href={backHref}
            className="inline-flex min-h-touch items-center rounded-control border border-line px-4 text-body font-semibold text-muted"
          >
            {strings.stock.backToStock}
          </Link>
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex min-h-touch items-center rounded-control bg-primary px-5 text-body font-bold text-white disabled:opacity-60"
          >
            {isSubmitting
              ? strings.stock.itemForm.saving
              : strings.stock.itemForm.save}
          </button>
        </div>
      </form>
    </div>
  );
}
