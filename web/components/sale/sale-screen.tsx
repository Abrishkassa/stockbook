"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  useFieldArray,
  useForm,
  useWatch,
  type FieldPath,
} from "react-hook-form";
import type {
  CustomerSummary,
  InvoiceCreateResponse,
  ItemListItem,
  LastPrice,
  ReceivingAccount,
} from "@/lib/api/types";
import {
  createIdempotencyKey,
  IDEMPOTENCY_HEADER,
} from "@/lib/idempotency";
import { formatEtb } from "@/lib/money";
import {
  INVOICE_PAYMENT_METHODS,
  activeAccountsForMethod,
  paymentMethodLabel,
} from "@/lib/payment-methods";
import {
  SALE_TYPES,
  buildSalePreview,
  lastPriceForItem,
  priceInputValue,
  unitForLastPrice,
  unitsForItem,
  validateSaleValues,
  type SaleFormValues,
} from "@/lib/sale";
import {
  addItemToCart,
  pageAfterSearch,
} from "@/lib/sale-picker";
import {
  formatCentsEtb,
  formatQuantityMilli,
} from "@/lib/sale-math";
import { writeLastSaleNotice } from "@/lib/saved-sale";
import { strings } from "@/lib/strings";
import { ProductPicker } from "./product-picker";
import { SearchPicker, type SearchOption } from "./search-picker";

type SaleScreenProps = {
  items: ItemListItem[];
  customers: CustomerSummary[];
  initialLastPrices: LastPrice[];
  accounts: ReceivingAccount[];
};

type ApiErrorBody = {
  message?: unknown;
  field?: unknown;
};

type AutoPrice = {
  unit: string;
  price: string;
};

const NO_LAST_PRICES: LastPrice[] = [];

const compactField =
  "h-touch min-h-touch w-full rounded-control border border-line bg-card px-2 text-body text-ink placeholder:text-muted/70 xl:h-control-compact xl:min-h-control-compact xl:text-small";

export function SaleScreen({
  items,
  customers,
  initialLastPrices,
  accounts,
}: SaleScreenProps) {
  const router = useRouter();
  const [idempotencyKey, setIdempotencyKey] = useState(createIdempotencyKey);
  const [customerQuery, setCustomerQuery] = useState("");
  const [productQuery, setProductQuery] = useState("");
  const [inStockOnly, setInStockOnly] = useState(false);
  const [productPage, setProductPage] = useState(1);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [customerPrices, setCustomerPrices] = useState<
    Record<string, LastPrice[]>
  >({});
  const [autoPrices, setAutoPrices] = useState<Record<string, AutoPrice>>({});
  const autoPricesRef = useRef<Record<string, AutoPrice>>({});

  const {
    register,
    control,
    handleSubmit,
    getValues,
    setValue,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<SaleFormValues>({
    defaultValues: {
      type: SALE_TYPES.cash,
      customerId: "",
      paymentMethod: "Cash",
      receivingAccountId: "",
      paymentReference: "",
      lines: [],
    },
  });

  const { fields, append, remove } = useFieldArray({
    control,
    name: "lines",
  });

  const saleType = useWatch({ control, name: "type" }) ?? SALE_TYPES.cash;
  const customerId = useWatch({ control, name: "customerId" }) ?? "";
  const paymentMethod =
    useWatch({ control, name: "paymentMethod" }) ?? "Cash";
  const receivingAccountId =
    useWatch({ control, name: "receivingAccountId" }) ?? "";
  const paymentReference =
    useWatch({ control, name: "paymentReference" }) ?? "";
  const watchedLines = useWatch({ control, name: "lines" });
  const values = useMemo<SaleFormValues>(
    () => ({
      type: saleType,
      customerId,
      paymentMethod,
      receivingAccountId,
      paymentReference,
      lines:
        watchedLines?.map((line) => ({
          itemId: line?.itemId ?? "",
          itemQuery: line?.itemQuery ?? "",
          unit: line?.unit ?? "",
          quantity: line?.quantity ?? "",
          unitPrice: line?.unitPrice ?? "",
        })) ?? [],
    }),
    [
      customerId,
      paymentMethod,
      paymentReference,
      receivingAccountId,
      saleType,
      watchedLines,
    ],
  );
  const methodAccounts = activeAccountsForMethod(accounts, paymentMethod);
  const selectedCustomer = customers.find(
    (customer) => customer.id === customerId,
  );
  const preview = useMemo(
    () => buildSalePreview(values, items),
    [items, values],
  );

  const cachedCustomerPrices = customerId
    ? customerPrices[customerId]
    : undefined;
  const usingCustomerPrices = customerId !== "";
  const lastPriceLoading =
    usingCustomerPrices && cachedCustomerPrices === undefined;
  const activeLastPrices = usingCustomerPrices
    ? (cachedCustomerPrices ?? NO_LAST_PRICES)
    : initialLastPrices;

  useEffect(() => {
    if (!usingCustomerPrices || cachedCustomerPrices !== undefined) return;

    const controller = new AbortController();
    let cancelled = false;

    void (async () => {
      let prices = initialLastPrices;
      try {
        const response = await fetch(
          `/api/items/last-prices?customerId=${encodeURIComponent(customerId)}`,
          { signal: controller.signal },
        );

        if (response.status === 401) {
          router.push("/api/session/expired");
          return;
        }

        if (response.ok) {
          const body = (await response.json()) as unknown;
          if (Array.isArray(body)) prices = body as LastPrice[];
        }
      } catch (error) {
        if (
          cancelled ||
          (error instanceof Error && error.name === "AbortError")
        ) {
          return;
        }
        // Last price is only a suggestion; a failed lookup must not block a sale.
        prices = initialLastPrices;
      }

      if (cancelled) return;
      setCustomerPrices((current) => {
        if (current[customerId] !== undefined) return current;
        return { ...current, [customerId]: prices };
      });
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [
    cachedCustomerPrices,
    customerId,
    initialLastPrices,
    router,
    usingCustomerPrices,
  ]);

  useEffect(() => {
    if (lastPriceLoading) return;

    const currentAuto = autoPricesRef.current;
    const nextAuto = { ...currentAuto };
    let changed = false;

    fields.forEach((field, index) => {
      const line = getValues(`lines.${index}`);
      if (!line?.itemId) {
        if (nextAuto[field.id]) {
          delete nextAuto[field.id];
          changed = true;
        }
        return;
      }

      const item = items.find((candidate) => candidate.id === line.itemId);
      if (!item) return;

      const price = lastPriceForItem(activeLastPrices, item.id);
      const unit = price ? unitForLastPrice(item, price) : null;
      const currentPrice = line.unitPrice.trim();
      const auto = currentAuto[field.id];
      const suggestion = price ? priceInputValue(price) : "";
      const priceIsAuto =
        auto !== undefined &&
        currentPrice === auto.price &&
        line.unit === auto.unit;
      const matchesSuggestion =
        Boolean(price && unit) &&
        currentPrice !== "" &&
        currentPrice === suggestion &&
        line.unit === unit;

      if (!price || !unit) {
        if (auto && priceIsAuto) {
          setValue(`lines.${index}.unitPrice`, "", {
            shouldDirty: true,
          });
          delete nextAuto[field.id];
          changed = true;
        }
        return;
      }

      if (currentPrice !== "" && !priceIsAuto && !matchesSuggestion) {
        if (auto) {
          delete nextAuto[field.id];
          changed = true;
        }
        return;
      }

      const defaultUnit = !line.unit || line.unit === item.baseUnit;
      if (
        !priceIsAuto &&
        !matchesSuggestion &&
        line.unit &&
        line.unit !== unit &&
        !defaultUnit
      ) {
        if (auto) {
          delete nextAuto[field.id];
          changed = true;
        }
        return;
      }

      const inputValue = suggestion;
      if (line.unit !== unit) {
        setValue(`lines.${index}.unit`, unit, {
          shouldDirty: true,
          shouldValidate: true,
        });
      }
      if (currentPrice !== inputValue) {
        setValue(`lines.${index}.unitPrice`, inputValue, {
          shouldDirty: true,
        });
      }

      if (!auto || auto.unit !== unit || auto.price !== inputValue) {
        nextAuto[field.id] = { unit, price: inputValue };
        changed = true;
      }
    });

    if (changed) {
      autoPricesRef.current = nextAuto;
      setAutoPrices(nextAuto);
    }
  }, [
    activeLastPrices,
    fields,
    getValues,
    items,
    lastPriceLoading,
    setValue,
  ]);

  useEffect(() => {
    if (!reviewOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setReviewOpen(false);
    }

    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [reviewOpen]);

  const customerOptions: SearchOption[] = customers.map((customer) => ({
    id: customer.id,
    label: customer.name,
    meta: [
      customer.phone,
      strings.sale.customerOwes(formatEtb(customer.balanceOwed)),
    ]
      .filter(Boolean)
      .join(" · "),
  }));

  const total = formatCentsEtb(preview.totalCents);
  const lines = strings.sale.lineCount(values.lines.length);

  let summary = strings.sale.summaryCash(total, lines);
  if (saleType === SALE_TYPES.credit) {
    summary = selectedCustomer
      ? strings.sale.summaryCredit(selectedCustomer.name, total, lines)
      : strings.sale.summaryCreditPending;
  }

  const onSubmit = handleSubmit(async (formValues) => {
    setFormError(null);
    clearErrors();

    const parsed = validateSaleValues(formValues, items, customers, accounts);
    if (!parsed.ok) {
      for (const issue of parsed.issues) {
        if (issue.path === "lines") {
          setFormError(issue.message);
        } else {
          setError(issue.path as FieldPath<SaleFormValues>, {
            type: "validate",
            message: issue.message,
          });
        }
      }
      return;
    }

    try {
      const response = await fetch("/api/invoices", {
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
        .catch(() => null)) as (InvoiceCreateResponse & ApiErrorBody) | null;

      if (!response.ok) {
        const message =
          typeof body?.message === "string"
            ? body.message
            : strings.sale.saveError;
        const field = typeof body?.field === "string" ? body.field : null;

        if (
          field === "type" ||
          field === "customerId" ||
          field === "paymentMethod" ||
          field === "receivingAccountId" ||
          field === "paymentReference" ||
          field?.startsWith("lines.")
        ) {
          setError(field as FieldPath<SaleFormValues>, {
            type: "server",
            message,
          });
        } else {
          setFormError(message);
        }
        return;
      }

      if (!body || typeof body.id !== "string") {
        setFormError(strings.errors.requestFailed);
        return;
      }

      const baseUnits: Record<string, string> = {};
      for (const warning of body.warnings) {
        const item = items.find((candidate) => candidate.id === warning.itemId);
        if (item) baseUnits[warning.itemId] = item.baseUnit;
      }

      try {
        writeLastSaleNotice(window.sessionStorage, {
          invoiceId: body.id,
          warnings: body.warnings,
          baseUnits,
        });
      } catch {
        // The sale is saved even if the browser blocks sessionStorage.
      }

      setSaved(true);
      setIdempotencyKey(createIdempotencyKey());
      router.push(`/invoices/${body.id}`);
    } catch {
      setFormError(strings.errors.backendUnavailable);
    }
  });

  function updateAutoPrice(fieldId: string, value: AutoPrice | null) {
    setAutoPrices((current) => {
      const next = { ...current };
      if (value) next[fieldId] = value;
      else delete next[fieldId];
      autoPricesRef.current = next;
      return next;
    });
  }

  function handleAddItem(item: ItemListItem) {
    const currentLines = getValues("lines") ?? [];
    const nextLines = addItemToCart(currentLines, item, activeLastPrices);

    if (nextLines.length === currentLines.length) {
      const index = currentLines.findIndex((line) => line.itemId === item.id);
      if (index >= 0) {
        setValue(
          `lines.${index}.quantity`,
          nextLines[index]?.quantity ?? "1",
          { shouldDirty: true, shouldValidate: true },
        );
        clearErrors(`lines.${index}.quantity`);
      }
      return;
    }

    const added = nextLines[nextLines.length - 1];
    if (added) append(added);
    clearErrors("lines");
  }

  function handleProductQueryChange(nextQuery: string) {
    setProductQuery(nextQuery);
    setProductPage((current) =>
      pageAfterSearch(current, productQuery, nextQuery),
    );
  }

  function handleCustomerSelect(option: SearchOption) {
    setValue("customerId", option.id, {
      shouldDirty: true,
      shouldValidate: true,
    });
    setCustomerQuery(option.label);
    clearErrors("customerId");
  }

  function clearCustomer() {
    setValue("customerId", "", { shouldDirty: true });
    setCustomerQuery("");
    clearErrors("customerId");
  }

  const saveDisabled =
    isSubmitting || saved || items.length === 0 || lastPriceLoading;
  const saveLabel = saved
    ? strings.sale.saved
    : isSubmitting
      ? strings.sale.saving
      : strings.sale.save;

  return (
    <div className="min-h-dvh bg-page xl:fixed xl:inset-y-0 xl:left-sidebar xl:right-0 xl:z-10 xl:flex xl:h-dvh xl:flex-col xl:overflow-hidden xl:p-5">
      <header className="shrink-0 xl:flex xl:h-sale-header xl:items-center xl:gap-4">
        <div className="min-w-0 xl:flex xl:flex-1 xl:items-baseline xl:gap-2">
          <h1 className="text-page-title font-bold leading-tight text-ink xl:leading-none">
            {strings.sale.title}
          </h1>
          <p className="mt-1 text-small text-muted xl:mt-0 xl:truncate">
            {strings.sale.picker.hint}
          </p>
        </div>

        <div className="mt-3 flex min-w-0 items-center gap-2 xl:mt-0 xl:shrink-0 xl:gap-3">
          <input
            type="text"
            autoComplete="off"
            aria-label={strings.sale.picker.searchLabel}
            placeholder={strings.sale.picker.searchPlaceholder}
            value={productQuery}
            onChange={(event) => handleProductQueryChange(event.target.value)}
            className="h-touch min-h-touch min-w-0 flex-1 rounded-control border border-line bg-card px-3 text-body text-ink placeholder:text-muted/70 xl:h-control xl:min-h-control xl:w-sale-search xl:flex-none xl:text-small"
          />
          <label className="flex min-h-touch shrink-0 cursor-pointer items-center gap-2 text-small font-semibold text-muted">
            <input
              type="checkbox"
              checked={inStockOnly}
              onChange={(event) => {
                setInStockOnly(event.target.checked);
                setProductPage(1);
              }}
              className="size-5 accent-primary"
            />
            {strings.sale.picker.inStockOnly}
          </label>
        </div>
      </header>

      <form
        noValidate
        onSubmit={onSubmit}
        className="mt-4 flex min-h-0 flex-1 flex-col gap-4 xl:mt-3 xl:flex-row xl:gap-sale-gap"
      >
        <ProductPicker
          items={items}
          lastPrices={activeLastPrices}
          cartLines={values.lines}
          query={productQuery}
          inStockOnly={inStockOnly}
          page={productPage}
          onAdd={handleAddItem}
          onPageChange={setProductPage}
        />

        <aside
          aria-label={reviewOpen ? strings.sale.reviewTitle : strings.sale.title}
          role={reviewOpen ? "dialog" : undefined}
          aria-modal={reviewOpen ? "true" : undefined}
          className={`${
            reviewOpen
              ? "fixed inset-0 z-40 flex h-dvh flex-col bg-card"
              : "hidden"
          } xl:static xl:z-auto xl:flex xl:h-full xl:w-cart xl:shrink-0 xl:flex-col xl:rounded-card xl:border xl:border-line xl:bg-card xl:p-cart-pad`}
        >
          <div className="flex shrink-0 items-center justify-between border-b border-line p-4 xl:hidden">
            <h2 className="text-body font-bold text-ink">
              {strings.sale.reviewTitle}
            </h2>
            <button
              type="button"
              onClick={() => setReviewOpen(false)}
              className="min-h-touch rounded-control border border-line px-3 text-small font-semibold text-muted"
            >
              {strings.sale.closeReview}
            </button>
          </div>

          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4 xl:gap-cart-gap xl:overflow-hidden xl:p-0">
            <div>
              <div
                role="radiogroup"
                aria-label={strings.sale.typeLabel}
                className="grid h-touch grid-cols-2 gap-0.5 rounded-control bg-page p-0.5 xl:h-control-compact"
              >
                {[SALE_TYPES.cash, SALE_TYPES.credit].map((type) => (
                  <label key={type} className="relative">
                    <input
                      type="radio"
                      value={type}
                      className="peer sr-only"
                      {...register("type", {
                        onChange: () => clearErrors(["type", "customerId"]),
                      })}
                    />
                    <span className="flex h-full cursor-pointer items-center justify-center rounded-control border border-transparent text-small font-bold text-muted peer-checked:border-line peer-checked:bg-card peer-checked:text-primary peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-primary peer-focus-visible:outline-offset-2">
                      {type === SALE_TYPES.cash
                        ? strings.sale.cash
                        : strings.sale.credit}
                    </span>
                  </label>
                ))}
              </div>
              {errors.type?.message ? (
                <p className="mt-1 text-small text-danger">
                  {errors.type.message}
                </p>
              ) : null}
            </div>

            {saleType === SALE_TYPES.cash ? (
              <div className="grid gap-1.5">
                <div className="grid grid-cols-2 gap-1.5">
                  <div>
                    <label
                      htmlFor="sale-payment-method"
                      className="block text-small font-semibold text-ink"
                    >
                      {strings.sale.paymentMethodLabel}
                    </label>
                    <select
                      id="sale-payment-method"
                      className={`${compactField} mt-1`}
                      aria-invalid={errors.paymentMethod ? "true" : "false"}
                      {...register("paymentMethod", {
                        onChange: () => {
                          setValue("receivingAccountId", "", {
                            shouldDirty: true,
                          });
                          clearErrors([
                            "receivingAccountId",
                            "paymentReference",
                          ]);
                        },
                      })}
                    >
                      {INVOICE_PAYMENT_METHODS.map((method) => (
                        <option key={method} value={method}>
                          {paymentMethodLabel(method)}
                        </option>
                      ))}
                    </select>
                    {errors.paymentMethod?.message ? (
                      <p className="mt-1 text-small text-danger">
                        {errors.paymentMethod.message}
                      </p>
                    ) : null}
                  </div>

                  <div>
                    <label
                      htmlFor="sale-payment-reference"
                      className="block text-small font-semibold text-ink"
                    >
                      {strings.sale.paymentReferenceLabel}
                    </label>
                    <input
                      id="sale-payment-reference"
                      type="text"
                      autoComplete="off"
                      maxLength={100}
                      placeholder={strings.sale.paymentReferencePlaceholder}
                      className={`${compactField} mt-1`}
                      aria-invalid={
                        errors.paymentReference ? "true" : "false"
                      }
                      {...register("paymentReference")}
                    />
                    {errors.paymentReference?.message ? (
                      <p className="mt-1 text-small text-danger">
                        {errors.paymentReference.message}
                      </p>
                    ) : null}
                  </div>
                </div>

                {paymentMethod !== "Cash" ? (
                  <div>
                    <label
                      htmlFor="sale-receiving-account"
                      className="block text-small font-semibold text-ink"
                    >
                      {strings.sale.receivingAccountLabel}
                    </label>
                    <select
                      id="sale-receiving-account"
                      className={`${compactField} mt-1`}
                      aria-invalid={
                        errors.receivingAccountId ? "true" : "false"
                      }
                      {...register("receivingAccountId")}
                    >
                      <option value="">
                        {strings.sale.receivingAccountPlaceholder}
                      </option>
                      {methodAccounts.map((account) => (
                        <option key={account.id} value={account.id}>
                          {[account.name, account.accountNumber]
                            .filter(Boolean)
                            .join(" · ")}
                        </option>
                      ))}
                    </select>
                    {errors.receivingAccountId?.message ? (
                      <p className="mt-1 text-small text-danger">
                        {errors.receivingAccountId.message}
                      </p>
                    ) : null}
                    {methodAccounts.length === 0 ? (
                      <p className="mt-1 text-small font-semibold text-warning-text">
                        {strings.sale.noActiveAccounts(
                          paymentMethodLabel(paymentMethod),
                        )}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}

            <div>
              {customers.length === 0 && saleType === SALE_TYPES.credit ? (
                <div
                  className="rounded-control border border-warning-text/30 bg-warning-bg p-2 text-small text-warning-text"
                  role="status"
                >
                  {strings.sale.customerMissing}
                </div>
              ) : (
                <SearchPicker
                  inputId="sale-customer"
                  label={strings.sale.customerLabel}
                  placeholder={
                    saleType === SALE_TYPES.cash
                      ? strings.sale.walkIn
                      : strings.sale.customerPlaceholder
                  }
                  query={customerQuery}
                  onQueryChange={(value) => {
                    setCustomerQuery(value);
                    if (value !== selectedCustomer?.name) {
                      setValue("customerId", "", { shouldDirty: true });
                    }
                  }}
                  options={customerOptions}
                  selectedId={customerId}
                  onSelect={handleCustomerSelect}
                  emptyText={strings.sale.customerEmpty}
                  error={errors.customerId?.message}
                  compact
                />
              )}
              {selectedCustomer ? (
                <div className="mt-1 flex items-center justify-between gap-2 text-small text-muted">
                  <span className="truncate">
                    {strings.sale.currentlyOwes(
                      formatEtb(selectedCustomer.balanceOwed),
                    )}
                  </span>
                  <button
                    type="button"
                    aria-label={strings.sale.clearCustomer}
                    onClick={clearCustomer}
                    className="shrink-0 rounded-control px-1 font-semibold text-primary"
                  >
                    {strings.sale.walkIn}
                  </button>
                </div>
              ) : null}
            </div>

            <section
              aria-labelledby="sale-cart-heading"
              className="flex flex-col xl:min-h-0 xl:flex-1"
            >
              <div className="no-scrollbar xl:min-h-0 xl:flex-1 xl:overflow-y-auto">
                <h2
                  id="sale-cart-heading"
                  className="sticky top-0 z-10 bg-card pb-1 text-body font-bold text-ink"
                >
                  {strings.sale.cartTitle(values.lines.length)}
                </h2>

                {fields.length === 0 ? (
                  <p className="py-2 text-small text-muted">
                    {strings.sale.cartEmpty}
                  </p>
                ) : (
                  <ul className="space-y-2 xl:space-y-cart-gap">
                    {fields.map((field, index) => {
                      const line = values.lines[index];
                      if (!line) return null;

                      const item = items.find(
                        (candidate) => candidate.id === line.itemId,
                      );
                      const unitNames = item ? unitsForItem(item) : [];
                      const linePreview = preview.lines[index];
                      const lineTotal =
                        linePreview?.cents !== null &&
                        linePreview?.cents !== undefined
                          ? formatCentsEtb(linePreview.cents)
                          : "—";
                      const stockLeft =
                        linePreview?.stockLeftMilli !== null &&
                        linePreview?.stockLeftMilli !== undefined &&
                        item
                          ? formatQuantityMilli(linePreview.stockLeftMilli)
                          : null;
                      const stockWarning =
                        linePreview?.stockLeftMilli !== null &&
                        linePreview?.stockLeftMilli !== undefined &&
                        linePreview.stockLeftMilli < 0n;
                      const lineErrors = errors.lines?.[index];
                      const lineMessages = [
                        lineErrors?.itemId?.message,
                        lineErrors?.unit?.message,
                        lineErrors?.quantity?.message,
                        lineErrors?.unitPrice?.message,
                      ].filter((message): message is string =>
                        Boolean(message),
                      );
                      const itemName = item?.name ?? strings.sale.picker.product;

                      return (
                        <li
                          key={field.id}
                          className="rounded-control border border-line bg-page/40 p-2"
                        >
                          <div className="flex items-start gap-1">
                            <p
                              className="min-w-0 flex-1 truncate text-small font-bold text-ink"
                              title={itemName}
                            >
                              {itemName}
                            </p>
                            <button
                              type="button"
                              aria-label={strings.sale.removeLine(itemName)}
                              onClick={() => {
                                remove(index);
                                updateAutoPrice(field.id, null);
                              }}
                              className="grid size-touch shrink-0 place-items-center rounded-control text-body leading-none text-muted hover:bg-page xl:size-remove"
                            >
                              <span aria-hidden="true">✕</span>
                            </button>
                          </div>

                          <div className="mt-1 flex items-center gap-1.5">
                            <div className="w-cart-qty shrink-0">
                              <label
                                htmlFor={`sale-quantity-${field.id}`}
                                className="sr-only"
                              >
                                {strings.sale.quantityLabel}
                              </label>
                              <input
                                id={`sale-quantity-${field.id}`}
                                type="text"
                                inputMode="decimal"
                                autoComplete="off"
                                placeholder="0"
                                className={`${compactField} px-1.5 text-center tabular-nums`}
                                aria-invalid={
                                  lineErrors?.quantity ? "true" : "false"
                                }
                                {...register(`lines.${index}.quantity`)}
                              />
                            </div>

                            <div className="min-w-0 flex-[0.9]">
                              <label
                                htmlFor={`sale-unit-${field.id}`}
                                className="sr-only"
                              >
                                {strings.sale.unitLabel}
                              </label>
                              <select
                                id={`sale-unit-${field.id}`}
                                className={`${compactField} px-1`}
                                aria-invalid={
                                  lineErrors?.unit ? "true" : "false"
                                }
                                {...register(`lines.${index}.unit`, {
                                  onChange: (event) => {
                                    const auto = autoPrices[field.id];
                                    if (
                                      auto &&
                                      event.target.value !== auto.unit
                                    ) {
                                      if (
                                        getValues(
                                          `lines.${index}.unitPrice`,
                                        ) === auto.price
                                      ) {
                                        setValue(
                                          `lines.${index}.unitPrice`,
                                          "",
                                          { shouldDirty: true },
                                        );
                                      }
                                      updateAutoPrice(field.id, null);
                                    }
                                  },
                                })}
                              >
                                {unitNames.map((unitName) => (
                                  <option key={unitName} value={unitName}>
                                    {unitName}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div className="min-w-0 flex-[1.1]">
                              <label
                                htmlFor={`sale-price-${field.id}`}
                                className="sr-only"
                              >
                                {strings.sale.priceLabel}
                              </label>
                              <input
                                id={`sale-price-${field.id}`}
                                type="text"
                                inputMode="decimal"
                                autoComplete="off"
                                placeholder="0.00"
                                className={`${compactField} px-1.5 tabular-nums`}
                                aria-invalid={
                                  lineErrors?.unitPrice ? "true" : "false"
                                }
                                {...register(`lines.${index}.unitPrice`, {
                                  onChange: () =>
                                    updateAutoPrice(field.id, null),
                                })}
                              />
                            </div>

                            <p className="shrink-0 text-right text-small font-bold tabular-nums text-ink">
                              <span className="sr-only">
                                {strings.sale.lineTotal}:{" "}
                              </span>
                              {lineTotal}
                            </p>
                          </div>

                          {stockLeft !== null && line.unit ? (
                            <p
                              className={`mt-1 truncate text-small ${
                                stockWarning
                                  ? "font-semibold text-warning-text"
                                  : "text-muted"
                              }`}
                            >
                              {stockWarning
                                ? strings.sale.stockBelowZero
                                : strings.sale.stockLeft(stockLeft, line.unit)}
                            </p>
                          ) : null}

                          {lineMessages.length > 0 ? (
                            <p className="mt-1 text-small text-danger">
                              {lineMessages.join(" ")}
                            </p>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </section>

            {preview.stockWarnings.length > 0 ? (
              <div
                className="rounded-control bg-warning-bg px-2 py-1 text-small text-warning-text"
                role="status"
              >
                <p className="font-semibold">
                  {strings.sale.stockBelowZero}
                </p>
                <p className="truncate">
                  {preview.stockWarnings
                    .map((warning) => warning.item.name)
                    .join(", ")}
                </p>
              </div>
            ) : null}

            {formError ? (
              <p className="text-small text-danger" role="alert">
                {formError}
              </p>
            ) : null}

            <p className="text-small text-muted">{summary}</p>

            <div className="flex items-end justify-between gap-2">
              <span className="text-small font-semibold text-muted">
                {strings.sale.total}
              </span>
              <span className="text-stat font-bold tabular-nums text-ink">
                {total}
              </span>
            </div>
          </div>

          <div className="shrink-0 border-t border-line bg-card p-4 xl:border-0 xl:p-0 xl:pt-cart-gap">
            <button
              type="submit"
              disabled={saveDisabled}
              aria-busy={isSubmitting}
              className="flex h-touch min-h-touch w-full items-center justify-center rounded-control bg-primary px-4 text-body font-bold text-white disabled:opacity-60 xl:h-save xl:min-h-save xl:text-small"
            >
              {saveLabel}
            </button>
          </div>
        </aside>

        <div className="fixed inset-x-0 bottom-phone-bar z-30 border-t border-line bg-card p-3 xl:hidden print:hidden">
          <div className="mx-auto flex max-w-3xl items-center gap-3">
            <p className="min-w-0 flex-1 truncate text-small text-muted">
              <span className="font-semibold text-ink">
                {strings.sale.cartTitle(values.lines.length)}
              </span>
              <span className="mx-1">·</span>
              <span className="font-bold tabular-nums text-ink">{total}</span>
            </p>
            <button
              type="button"
              onClick={() => setReviewOpen(true)}
              className="min-h-touch shrink-0 rounded-control bg-primary px-5 text-body font-bold text-white"
            >
              {strings.sale.review}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
