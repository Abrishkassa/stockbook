"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type ChangeEvent } from "react";
import {
  useFieldArray,
  useForm,
  useWatch,
  type FieldPath,
} from "react-hook-form";
import { StatusPill } from "@/components/status-pill";
import { Pagination } from "@/components/ui/pagination";
import { usePageSize } from "@/components/ui/use-page-size";
import type {
  CreateReceiptResponse,
  ItemListItem,
  Role,
} from "@/lib/api/types";
import {
  addDeliveryLine,
  deliveryFinancialFieldsVisible,
  deliveryLinePreview,
  deliveryTotals,
  emptyDeliveryForm,
  emptyDeliveryLine,
  removeDeliveryLine,
  validateDeliveryValues,
  type DeliveryFormValues,
  type DeliveryLineValues,
} from "@/lib/delivery";
import {
  createIdempotencyKey,
  IDEMPOTENCY_HEADER,
} from "@/lib/idempotency";
import { formatQuantity } from "@/lib/quantity";
import { clampPage, pageCount } from "@/lib/pagination";
import { formatCentsEtb } from "@/lib/sale-math";
import { filterProducts } from "@/lib/sale-picker";
import { unitsForItem } from "@/lib/sale";
import { strings } from "@/lib/strings";

type DeliveryFormProps = {
  items: ItemListItem[];
  initialItemId?: string;
  role: Role;
};

type ApiErrorBody = {
  message?: unknown;
  field?: unknown;
};

const compactField =
  "min-h-control-compact w-full rounded-rail border border-field bg-card px-1.5 text-small text-ink placeholder:text-muted/70 tabular-nums disabled:bg-page";

function lineName(item: ItemListItem | null): string {
  return item?.name ?? strings.stock.delivery.product;
}

function errorMessage(error: unknown): string | null {
  if (typeof error === "string") return error;
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    return typeof message === "string" ? message : null;
  }
  return null;
}

function LineRow({
  line,
  index,
  item,
  canSetFinancials,
  onRemove,
  onChangePrice,
  register,
  setValue,
  errors,
}: {
  line: DeliveryLineValues;
  index: number;
  item: ItemListItem | null;
  canSetFinancials: boolean;
  onRemove: () => void;
  onChangePrice: (event: ChangeEvent<HTMLInputElement>) => void;
  register: ReturnType<typeof useForm<DeliveryFormValues>>["register"];
  setValue: ReturnType<typeof useForm<DeliveryFormValues>>["setValue"];
  errors: ReturnType<typeof useForm<DeliveryFormValues>>["formState"]["errors"];
}) {
  const preview = deliveryLinePreview(line, item);
  const lineErrors = errors.lines?.[index];
  const total =
    preview.totalCents === null ? "—" : formatCentsEtb(preview.totalCents);

  return (
    <li
      className={`grid items-center gap-1 border-b border-row py-1 last:border-0 ${
        canSetFinancials
          ? "grid-cols-[minmax(0,1fr)_3.5rem_4rem_2rem] xl:grid-cols-[minmax(0,1fr)_3.5rem_4rem_4.25rem_4.5rem_4.75rem_4rem_3.5rem_2rem]"
          : "grid-cols-[minmax(0,1fr)_3.5rem_4rem_2rem]"
      }`}
    >
      <p
        className="min-w-0 truncate text-small font-bold text-ink"
        title={lineName(item)}
      >
        {lineName(item)}
      </p>

      <div>
        <label htmlFor={`delivery-qty-${index}`} className="sr-only">
          {strings.stock.delivery.quantity}
        </label>
        <input
          id={`delivery-qty-${index}`}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          placeholder="0"
          className={`${compactField} px-1 text-center ${
            lineErrors?.quantity ? "ring-2 ring-danger" : ""
          }`}
          aria-invalid={lineErrors?.quantity ? "true" : "false"}
          {...register(`lines.${index}.quantity`)}
        />
      </div>

      <div>
        <label htmlFor={`delivery-unit-${index}`} className="sr-only">
          {strings.stock.delivery.unit}
        </label>
        <select
          id={`delivery-unit-${index}`}
          className={`${compactField} px-0.5`}
          {...register(`lines.${index}.unit`)}
        >
          {(item ? unitsForItem(item) : []).map((unit) => (
            <option key={unit} value={unit}>
              {unit}
            </option>
          ))}
        </select>
      </div>

      {canSetFinancials ? (
        <>
          <div>
            <label htmlFor={`delivery-cost-${index}`} className="sr-only">
              {strings.stock.delivery.unitCost}
            </label>
            <input
              id={`delivery-cost-${index}`}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              className={`${compactField} px-1 ${
                lineErrors?.unitCost ? "ring-2 ring-danger" : ""
              }`}
              {...register(`lines.${index}.unitCost`)}
            />
          </div>

          <p className="truncate text-right text-small font-bold tabular-nums text-ink">
            {preview.totalCents === null && line.unitCost.trim() === "" ? (
              <StatusPill tone="warning">
                {strings.stock.delivery.costPending}
              </StatusPill>
            ) : (
              total
            )}
          </p>

          <div>
            <label
              htmlFor={`delivery-price-${index}`}
              className="sr-only"
            >
              {strings.stock.delivery.sellingPrice}
            </label>
            <input
              id={`delivery-price-${index}`}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              className={`${compactField} px-1 ${
                lineErrors?.sellingPrice ? "ring-2 ring-danger" : ""
              }`}
              {...register(`lines.${index}.sellingPrice`, {
                onChange: onChangePrice,
              })}
            />
          </div>

          <p
            className={`truncate text-right text-small font-bold ${
              preview.margin?.tone === "danger"
                ? "text-danger"
                : preview.margin?.tone === "warning"
                  ? "text-warning-text"
                  : "text-primary"
            }`}
            title={strings.stock.delivery.margin}
          >
            {preview.margin
              ? strings.stock.delivery.marginValue(
                  preview.margin.text.replace("%", ""),
                )
              : "—"}
          </p>

          <label
            className="flex min-h-control-compact items-center gap-1 text-small font-semibold text-muted"
            title={strings.stock.delivery.updatePriceList}
          >
            <input
              type="checkbox"
              className="size-4 accent-primary"
              {...register(`lines.${index}.updatePrice`, {
                onChange: (event) => {
                  if (event.target.checked && line.sellingPrice.trim() === "") {
                    setValue(
                      `lines.${index}.updatePrice`,
                      false,
                      { shouldDirty: true },
                    );
                  }
                },
              })}
            />
            <span className="hidden 2xl:inline">
              {strings.stock.delivery.updatePriceList}
            </span>
            <span className="sr-only 2xl:hidden">
              {strings.stock.delivery.updatePriceList}
            </span>
          </label>
        </>
      ) : null}

      <button
        type="button"
        aria-label={strings.stock.delivery.remove}
        onClick={onRemove}
        className="grid size-7 place-items-center rounded-control text-body leading-none text-muted hover:bg-page"
      >
        <span aria-hidden="true">✕</span>
      </button>

      {lineErrors ? (
        <p className="col-span-full text-small text-danger">
          {Object.values(lineErrors)
            .map(errorMessage)
            .filter(Boolean)
            .join(" ")}
        </p>
      ) : null}
    </li>
  );
}

export function DeliveryForm({ items, initialItemId, role }: DeliveryFormProps) {
  const router = useRouter();
  const canSetFinancials = deliveryFinancialFieldsVisible(role);
  const initialItem = items.find((item) => item.id === initialItemId);
  const [idempotencyKey, setIdempotencyKey] = useState(createIdempotencyKey);
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{
    lines: number;
    pending: number;
  } | null>(null);
  const [query, setQuery] = useState("");
  const [productPage, setProductPage] = useState(1);
  const { ref: areaRef, pageSize } = usePageSize<HTMLDivElement>();

  const {
    register,
    control,
    handleSubmit,
    setValue,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<DeliveryFormValues>({
    defaultValues: {
      ...emptyDeliveryForm(),
      lines: initialItem ? [emptyDeliveryLine(initialItem)] : [],
    },
  });

  const { fields, replace } = useFieldArray({
    control,
    name: "lines",
  });

  const watchedLines = useWatch({ control, name: "lines" });
  const lines = useMemo(() => watchedLines ?? [], [watchedLines]);
  const supplierName = useWatch({ control, name: "supplierName" }) ?? "";
  const documentRef = useWatch({ control, name: "documentRef" }) ?? "";
  const values = useMemo<DeliveryFormValues>(
    () => ({
      supplierName,
      documentRef,
      lines: lines.map((line) => ({
        itemId: line?.itemId ?? "",
        quantity: line?.quantity ?? "",
        unit: line?.unit ?? "",
        unitCost: line?.unitCost ?? "",
        sellingPrice: line?.sellingPrice ?? "",
        updatePrice: line?.updatePrice ?? false,
      })),
    }),
    [documentRef, lines, supplierName],
  );

  const filtered = useMemo(() => filterProducts(items, query, false), [items, query]);
  const pages = pageCount(filtered.length, pageSize);
  const page = clampPage(productPage, pages);
  const visibleProducts = filtered.slice((page - 1) * pageSize, page * pageSize);

  const totals = useMemo(() => deliveryTotals(values, items), [items, values]);
  const validation = useMemo(
    () => validateDeliveryValues(values, items, canSetFinancials),
    [canSetFinancials, items, values],
  );

  function addProduct(item: ItemListItem) {
    setQuery("");
    setProductPage(1);
    clearErrors("lines");
    const next = addDeliveryLine(values.lines, item);
    if (next.length === values.lines.length) return;
    replace(next);
  }

  function removeLine(itemId: string) {
    replace(removeDeliveryLine(values.lines, itemId));
  }

  function handlePriceChange(
    index: number,
    event: ChangeEvent<HTMLInputElement>,
  ) {
    setValue(
      `lines.${index}.updatePrice`,
      event.target.value.trim() !== "",
      { shouldDirty: true },
    );
  }

  const onSubmit = handleSubmit(async (formValues) => {
    setFormError(null);
    setSaved(null);
    clearErrors();

    const parsed = validateDeliveryValues(
      formValues,
      items,
      canSetFinancials,
    );
    if (!parsed.ok) {
      for (const issue of parsed.issues) {
        setError(issue.path as FieldPath<DeliveryFormValues>, {
          type: "validate",
          message: issue.message,
        });
      }
      return;
    }

    try {
      const response = await fetch("/api/stock/receipts", {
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

      const body = (await response
        .json()
        .catch(() => null)) as (CreateReceiptResponse & ApiErrorBody) | null;

      if (!response.ok) {
        const message =
          typeof body?.message === "string"
            ? body.message
            : strings.stock.delivery.saveError;
        const field = typeof body?.field === "string" ? body.field : null;

        if (field && field.startsWith("lines.")) {
          setError(field as FieldPath<DeliveryFormValues>, {
            type: "server",
            message,
          });
        } else if (
          field === "supplierName" ||
          field === "documentRef" ||
          field === "lines"
        ) {
          setError(field, { type: "server", message });
        } else {
          setFormError(message);
        }
        return;
      }

      if (!body || !Array.isArray(body.lines)) {
        setFormError(strings.errors.requestFailed);
        return;
      }

      const pending = canSetFinancials
        ? body.lines.filter((line) => line.unitCostPerBase === null).length
        : 0;
      setSaved({ lines: body.lines.length, pending });
      setIdempotencyKey(createIdempotencyKey());
      replace([]);
      router.refresh();
    } catch {
      setFormError(strings.errors.backendUnavailable);
    }
  });

  const saveDisabled =
    isSubmitting || values.lines.length === 0 || !validation.ok;

  return (
    <div className="min-h-dvh bg-page xl:fixed xl:inset-y-0 xl:left-sidebar xl:right-0 xl:z-10 xl:flex xl:h-dvh xl:flex-col xl:overflow-hidden xl:p-5">
      <header className="shrink-0">
        <div className="flex min-w-0 items-baseline gap-2">
          <h1 className="truncate text-page-title font-bold text-ink">
            {strings.stock.delivery.title}
          </h1>
          <p className="hidden truncate text-small text-muted xl:block">
            {strings.stock.delivery.subtitle}
          </p>
        </div>
        <Link
          href="/stock"
          className="mt-1 inline-flex min-h-touch items-center text-small font-semibold text-primary xl:hidden"
        >
          {strings.stock.backToStock}
        </Link>
      </header>

      <form
        noValidate
        onSubmit={onSubmit}
        className="mt-3 flex min-h-0 flex-1 flex-col gap-3"
      >
        <section className="grid shrink-0 gap-2 rounded-control border border-line bg-card p-2 sm:grid-cols-2 xl:min-h-filter-strip xl:items-end">
          <div>
            <label
              htmlFor="delivery-supplier"
              className="block text-small font-bold text-muted"
            >
              {strings.stock.delivery.supplierLabel}
            </label>
            <input
              id="delivery-supplier"
              type="text"
              autoComplete="off"
              maxLength={200}
              placeholder={strings.stock.delivery.supplierPlaceholder}
              className={`${compactField} mt-1`}
              {...register("supplierName")}
            />
          </div>
          <div>
            <label
              htmlFor="delivery-reference"
              className="block text-small font-bold text-muted"
            >
              {strings.stock.delivery.documentRefLabel}
            </label>
            <input
              id="delivery-reference"
              type="text"
              autoComplete="off"
              maxLength={100}
              placeholder={strings.stock.delivery.documentRefPlaceholder}
              className={`${compactField} mt-1`}
              {...register("documentRef")}
            />
          </div>
        </section>

        {saved ? (
          <div
            className="shrink-0 rounded-control border border-primary/30 bg-primary-tint px-3 py-2 text-small text-primary"
            role="status"
          >
            <span className="font-bold">
              {strings.stock.delivery.saved(saved.lines)}
            </span>{" "}
            {saved.pending > 0 ? (
              <>
                <span>{strings.stock.delivery.savedPending(saved.pending)}</span>{" "}
                <Link
                  href="/stock/pending-costs"
                  className="font-bold underline underline-offset-2"
                >
                  {strings.stock.delivery.pendingLink}
                </Link>
              </>
            ) : null}
          </div>
        ) : null}

        {formError ? (
          <div
            className="shrink-0 rounded-control border border-danger/30 bg-danger-tint px-3 py-2 text-small text-danger"
            role="alert"
          >
            {formError}
          </div>
        ) : null}

        <div className="flex min-h-0 flex-1 flex-col gap-3 xl:flex-row">
          <section className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-control border border-line bg-card">
            <div className="flex shrink-0 items-center gap-2 border-b border-line px-2 py-1.5">
              <label htmlFor="delivery-search" className="sr-only">
                {strings.stock.delivery.searchLabel}
              </label>
              <input
                id="delivery-search"
                type="search"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setProductPage(1);
                }}
                placeholder={strings.stock.delivery.searchPlaceholder}
                className="min-h-control-compact min-w-0 flex-1 rounded-rail border border-field bg-card px-2 text-small text-ink"
              />
              <span className="shrink-0 text-small font-semibold text-muted">
                {strings.stock.itemCount(filtered.length)}
              </span>
            </div>

            <div ref={areaRef} className="min-h-0 flex-1 overflow-hidden">
              {visibleProducts.length === 0 ? (
                <p className="px-3 py-6 text-center text-small text-muted">
                  {items.length === 0
                    ? strings.stock.delivery.noProducts
                    : strings.stock.delivery.noMatches}
                </p>
              ) : (
                <ul>
                  {visibleProducts.map((item) => (
                    <li
                      key={item.id}
                      className="flex h-table-row items-center gap-2 border-b border-row px-2 last:border-0"
                    >
                      <div className="min-w-0 flex-1">
                        <p
                          className="truncate text-small font-bold text-ink"
                          title={item.name}
                        >
                          {item.name}
                        </p>
                        <p className="truncate text-small text-muted">
                          {formatQuantity(item.balance)} {item.baseUnit}
                          {item.sku ? ` · ${item.sku}` : ""}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => addProduct(item)}
                        className="inline-flex min-h-add shrink-0 items-center justify-center rounded-control border border-primary/40 bg-card px-2 text-small font-bold text-primary hover:bg-primary-tint"
                      >
                        {values.lines.some((line) => line.itemId === item.id)
                          ? strings.stock.delivery.added
                          : strings.stock.delivery.add}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <Pagination
              page={page}
              pageSize={pageSize}
              total={filtered.length}
              onPageChange={setProductPage}
              className="shrink-0"
            />
          </section>

          <aside className="flex min-h-0 w-full shrink-0 flex-col rounded-control border border-line bg-card p-2 xl:w-[39rem]">
            <div className="flex shrink-0 items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-card-title font-bold text-ink">
                  {strings.stock.delivery.linesTitle}
                </h2>
                <p className="hidden truncate text-small text-muted xl:block">
                  {strings.stock.delivery.linesHint}
                </p>
              </div>
              <span className="shrink-0 text-small font-semibold text-muted">
                {strings.sale.lineCount(values.lines.length)}
              </span>
            </div>

            {fields.length > 0 ? (
              <div
                className={`mt-1 hidden shrink-0 gap-1 border-b border-line pb-1 text-small font-bold text-muted xl:grid ${
                  canSetFinancials
                    ? "grid-cols-[minmax(0,1fr)_3.5rem_4rem_4.25rem_4.5rem_4.75rem_4rem_3.5rem_2rem]"
                    : "grid-cols-[minmax(0,1fr)_3.5rem_4rem_2rem]"
                }`}
              >
                <span>{strings.stock.delivery.product}</span>
                <span className="text-center">
                  {strings.stock.delivery.quantity}
                </span>
                <span>{strings.stock.delivery.unit}</span>
                {canSetFinancials ? (
                  <>
                    <span>{strings.stock.delivery.unitCost}</span>
                    <span className="text-right">
                      {strings.stock.delivery.lineTotal}
                    </span>
                    <span>{strings.stock.delivery.sellingPrice}</span>
                    <span>{strings.stock.delivery.margin}</span>
                    <span>{strings.stock.delivery.updatePriceList}</span>
                  </>
                ) : null}
                <span />
              </div>
            ) : null}

            <div className="no-scrollbar mt-1 min-h-0 flex-1 overflow-y-auto">
              {fields.length === 0 ? (
                <p className="py-4 text-small text-muted">
                  {strings.stock.delivery.emptyLines}
                </p>
              ) : (
                <ul>
                  {fields.map((field, index) => {
                    const line = values.lines[index];
                    if (!line) return null;
                    return (
                      <LineRow
                        key={field.id}
                        line={line}
                        index={index}
                        item={
                          items.find((item) => item.id === line.itemId) ?? null
                        }
                        canSetFinancials={canSetFinancials}
                        onRemove={() => removeLine(line.itemId)}
                        onChangePrice={(event) =>
                          handlePriceChange(index, event)
                        }
                        register={register}
                        setValue={setValue}
                        errors={errors}
                      />
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="mt-2 shrink-0 border-t border-line pt-2">
              {canSetFinancials ? (
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-small font-semibold text-muted">
                    {strings.stock.delivery.totalPurchase}
                  </span>
                  <span className="text-stat font-bold tabular-nums text-ink">
                    {formatCentsEtb(totals.totalCents)}
                  </span>
                </div>
              ) : null}
              {canSetFinancials && totals.hasPendingCost ? (
                <p className="mt-1 text-small font-semibold text-warning-text">
                  {strings.stock.delivery.costPending}
                </p>
              ) : null}
              <button
                type="submit"
                disabled={saveDisabled}
                aria-busy={isSubmitting}
                className="mt-2 flex min-h-save w-full items-center justify-center rounded-control bg-primary px-4 text-small font-bold text-white disabled:opacity-60"
              >
                {isSubmitting
                  ? strings.stock.delivery.saving
                  : strings.stock.delivery.save}
              </button>
            </div>
          </aside>
        </div>
      </form>
    </div>
  );
}
