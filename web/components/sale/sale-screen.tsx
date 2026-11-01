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
  receivingAccountLabel,
} from "@/lib/payment-methods";
import { formatQuantity } from "@/lib/quantity";
import {
  SALE_TYPES,
  buildSalePreview,
  emptySaleLine,
  lastPriceForItem,
  lastPriceNote,
  lastPriceSuggestion,
  priceInputValue,
  unitForLastPrice,
  unitsForItem,
  validateSaleValues,
  type SaleFormValues,
} from "@/lib/sale";
import {
  formatCentsEtb,
  formatQuantityMilli,
} from "@/lib/sale-math";
import { writeLastSaleNotice } from "@/lib/saved-sale";
import { fmt } from "@/lib/i18n";
import { useI18n, useStrings } from "@/lib/i18n/client";
import { localizedErrorMessage } from "@/lib/i18n/errors";
import { SearchPicker, type SearchOption } from "./search-picker";

type SaleScreenProps = {
  items: ItemListItem[];
  customers: CustomerSummary[];
  initialLastPrices: LastPrice[];
  accounts: ReceivingAccount[];
};

type ApiErrorBody = {
  code?: unknown;
  message?: unknown;
  field?: unknown;
};

type AutoPrice = {
  unit: string;
  price: string;
};

const NO_LAST_PRICES: LastPrice[] = [];

export function SaleScreen({
  items,
  customers,
  initialLastPrices,
  accounts,
}: SaleScreenProps) {
  const strings = useStrings();
  const { locale } = useI18n();
  const router = useRouter();
  const [idempotencyKey, setIdempotencyKey] = useState(createIdempotencyKey);
  const [customerQuery, setCustomerQuery] = useState("");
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
      lines: [emptySaleLine()],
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
        })) ?? [emptySaleLine()],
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
  const selectedAccount = methodAccounts.find(
    (account) => account.id === receivingAccountId,
  );
  const selectedCustomer = customers.find(
    (customer) => customer.id === values.customerId,
  );
  const preview = useMemo(
    () => buildSalePreview(values, items),
    [items, values],
  );

  const cachedCustomerPrices = customerId
    ? customerPrices[customerId]
    : undefined;
  const usingCustomerPrices =
    saleType === SALE_TYPES.credit && customerId !== "";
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
      const priceIsAuto =
        auto !== undefined &&
        currentPrice === auto.price &&
        line.unit === auto.unit;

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

      if (currentPrice !== "" && !priceIsAuto) {
        if (auto) {
          delete nextAuto[field.id];
          changed = true;
        }
        return;
      }

      const defaultUnit = !line.unit || line.unit === item.baseUnit;
      if (
        !priceIsAuto &&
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

      const inputValue = priceInputValue(price);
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

      if (
        !auto ||
        auto.unit !== unit ||
        auto.price !== inputValue
      ) {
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

  const customerOptions: SearchOption[] = customers.map((customer) => ({
    id: customer.id,
    label: customer.name,
    meta: [
      customer.phone,
      fmt(strings.sale.customerOwes, {
        amount: formatEtb(customer.balanceOwed, locale),
      }),
    ]
      .filter(Boolean)
      .join(" · "),
  }));

  const itemOptions: SearchOption[] = items.map((item) => ({
    id: item.id,
    label: item.name,
    meta: [
      item.sku,
      fmt(strings.sale.inStock, {
        quantity: formatQuantity(item.balance),
        unit: item.baseUnit,
      }),
    ]
      .filter(Boolean)
      .join(" · "),
  }));

  const total = formatCentsEtb(preview.totalCents, locale);
  const lines = fmt(strings.sale.lineCount, {
    count: values.lines.length,
  });

  let summary = fmt(strings.sale.summaryCash, { total, lines });
  if (saleType === SALE_TYPES.credit) {
    summary = selectedCustomer
      ? fmt(strings.sale.summaryCredit, {
          customer: selectedCustomer.name,
          total,
          lines,
        })
      : strings.sale.summaryCreditPending;
  }

  const onSubmit = handleSubmit(async (formValues) => {
    setFormError(null);
    clearErrors();

    const parsed = validateSaleValues(
      formValues,
      items,
      customers,
      accounts,
      strings,
    );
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
        const message = localizedErrorMessage(
          strings,
          typeof body?.code === "string" ? body.code : null,
          typeof body?.message === "string"
            ? body.message
            : strings.sale.saveError,
        );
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

  function handleItemQueryChange(index: number, value: string) {
    setValue(`lines.${index}.itemQuery`, value, { shouldDirty: true });
    const current = values.lines[index];
    const item = items.find((candidate) => candidate.id === current?.itemId);
    if (current?.itemId && value !== item?.name) {
      const fieldId = fields[index]?.id;
      const auto = fieldId ? autoPrices[fieldId] : undefined;
      if (auto && current?.unitPrice === auto.price) {
        setValue(`lines.${index}.unitPrice`, "", { shouldDirty: true });
      }
      if (fieldId) updateAutoPrice(fieldId, null);
      setValue(`lines.${index}.itemId`, "", { shouldDirty: true });
      setValue(`lines.${index}.unit`, "", { shouldDirty: true });
      clearErrors([`lines.${index}.itemId`, `lines.${index}.unit`]);
    }
  }

  function handleItemSelect(index: number, option: SearchOption) {
    const item = items.find((candidate) => candidate.id === option.id);
    if (!item) return;
    const fieldId = fields[index]?.id;
    const price = lastPriceForItem(activeLastPrices, item.id);
    const suggestion = price ? lastPriceSuggestion(item, price) : null;
    const unit = suggestion?.unit ?? item.baseUnit;

    setValue(`lines.${index}.itemId`, item.id, {
      shouldDirty: true,
      shouldValidate: true,
    });
    setValue(`lines.${index}.itemQuery`, item.name, { shouldDirty: true });
    setValue(`lines.${index}.unit`, unit, {
      shouldDirty: true,
      shouldValidate: true,
    });
    setValue(
      `lines.${index}.unitPrice`,
      suggestion?.unitPrice ?? "",
      { shouldDirty: true },
    );
    if (fieldId) {
      updateAutoPrice(
        fieldId,
        suggestion
          ? { unit: suggestion.unit, price: suggestion.unitPrice }
          : null,
      );
    }
    clearErrors([
      `lines.${index}.itemId`,
      `lines.${index}.unit`,
      `lines.${index}.unitPrice`,
    ]);
  }

  function handleCustomerSelect(option: SearchOption) {
    setValue("customerId", option.id, {
      shouldDirty: true,
      shouldValidate: true,
    });
    setCustomerQuery(option.label);
    clearErrors("customerId");
  }

  const saveDisabled =
    isSubmitting || saved || items.length === 0 || lastPriceLoading;

  return (
    <div className="space-y-5">
      <header>
        <p className="text-small font-semibold text-primary">
          {strings.sale.eyebrow}
        </p>
        <h1 className="mt-1 text-page-title font-bold text-ink">
          {strings.sale.title}
        </h1>
        <p className="mt-2 max-w-prose text-muted">{strings.sale.subtitle}</p>
      </header>

      {items.length === 0 ? (
        <div
          className="rounded-card border border-warning-text/30 bg-warning-bg p-4 text-warning-text"
          role="status"
        >
          <p className="font-semibold">{strings.sale.noItemsTitle}</p>
          <p className="mt-1 text-small">{strings.sale.noItemsBody}</p>
        </div>
      ) : null}

      <form
        className="grid gap-5 pb-36 lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-start lg:pb-0"
        onSubmit={onSubmit}
        noValidate
      >
        <div className="space-y-4">
          <section
            aria-labelledby="sale-type-heading"
            className="rounded-card border border-line bg-card p-4 md:p-5"
          >
            <h2 id="sale-type-heading" className="text-body font-bold text-ink">
              {strings.sale.typeLabel}
            </h2>

            <div
              role="radiogroup"
              aria-label={strings.sale.typeLabel}
              className="mt-3 grid grid-cols-2 gap-2 rounded-control bg-page p-1"
            >
              {[SALE_TYPES.cash, SALE_TYPES.credit].map((type) => (
                <label key={type} className="relative">
                  <input
                    type="radio"
                    value={type}
                    className="peer sr-only"
                    {...register("type", {
                      onChange: (event) => {
                        if (event.target.value === SALE_TYPES.cash) {
                          setValue("customerId", "");
                          setCustomerQuery("");
                          clearErrors("customerId");
                        }
                      },
                    })}
                  />
                  <span className="flex min-h-touch cursor-pointer items-center justify-center rounded-control border border-transparent text-body font-bold text-muted peer-checked:border-line peer-checked:bg-card peer-checked:text-primary peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-primary peer-focus-visible:outline-offset-2">
                    {type === SALE_TYPES.cash
                      ? strings.sale.cash
                      : strings.sale.credit}
                  </span>
                </label>
              ))}
            </div>

            {errors.type?.message ? (
              <p className="mt-2 text-small text-danger">
                {errors.type.message}
              </p>
            ) : null}

            {saleType === SALE_TYPES.cash ? (
              <>
                <p className="mt-3 text-small text-muted">
                  {strings.sale.cashHint}
                </p>
                <div className="mt-4 rounded-control border border-line bg-page/60 p-3">
                  <h3 className="text-small font-bold text-ink">
                    {strings.sale.paymentTitle}
                  </h3>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="sale-payment-method"
                        className="block text-small font-semibold text-ink"
                      >
                        {strings.sale.paymentMethodLabel}
                      </label>
                      <select
                        id="sale-payment-method"
                        className="mt-1.5 h-12 w-full rounded-control border border-line bg-card px-3 text-body text-ink"
                        aria-invalid={
                          errors.paymentMethod ? "true" : "false"
                        }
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
                            {paymentMethodLabel(method, strings)}
                          </option>
                        ))}
                      </select>
                      {errors.paymentMethod?.message ? (
                        <p className="mt-1.5 text-small text-danger">
                          {errors.paymentMethod.message}
                        </p>
                      ) : null}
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
                          className="mt-1.5 h-12 w-full rounded-control border border-line bg-card px-3 text-body text-ink"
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
                              {receivingAccountLabel(account)}
                            </option>
                          ))}
                        </select>
                        {errors.receivingAccountId?.message ? (
                          <p className="mt-1.5 text-small text-danger">
                            {errors.receivingAccountId.message}
                          </p>
                        ) : null}
                      </div>
                    ) : null}

                    <div
                      className={
                        paymentMethod === "Cash" ? "" : "sm:col-span-2"
                      }
                    >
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
                        className="mt-1.5 h-12 w-full rounded-control border border-line bg-card px-3 text-body text-ink"
                        aria-invalid={
                          errors.paymentReference ? "true" : "false"
                        }
                        {...register("paymentReference")}
                      />
                      {errors.paymentReference?.message ? (
                        <p className="mt-1.5 text-small text-danger">
                          {errors.paymentReference.message}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <p className="mt-2 text-small text-muted">
                    {strings.sale.paymentMethodHint}
                  </p>
                  {paymentMethod !== "Cash" &&
                  methodAccounts.length === 0 ? (
                    <p className="mt-2 text-small font-semibold text-warning-text">
                      {fmt(strings.sale.noActiveAccounts, {
                        method: paymentMethodLabel(paymentMethod, strings),
                      })}
                    </p>
                  ) : null}
                  {selectedAccount?.holderName ? (
                    <p className="mt-2 text-small text-muted">
                      {selectedAccount.holderName}
                    </p>
                  ) : null}
                </div>
              </>
            ) : (
              <div className="mt-4">
                {customers.length === 0 ? (
                  <div
                    className="rounded-control border border-warning-text/30 bg-warning-bg p-3 text-small text-warning-text"
                    role="status"
                  >
                    {strings.sale.customerMissing}
                  </div>
                ) : (
                  <>
                    <div className="flex items-end gap-2">
                      <div className="min-w-0 flex-1">
                        <SearchPicker
                          inputId="sale-customer"
                          label={strings.sale.customerLabel}
                          placeholder={strings.sale.customerPlaceholder}
                          query={customerQuery}
                          onQueryChange={(value) => {
                            setCustomerQuery(value);
                            if (value !== selectedCustomer?.name) {
                              setValue("customerId", "");
                            }
                          }}
                          options={customerOptions}
                          selectedId={values.customerId}
                          onSelect={handleCustomerSelect}
                          emptyText={strings.sale.customerEmpty}
                          error={errors.customerId?.message}
                        />
                      </div>
                      {selectedCustomer ? (
                        <button
                          type="button"
                          className="mb-0.5 min-h-touch rounded-control border border-line px-3 text-small font-semibold text-muted"
                          onClick={() => {
                            setValue("customerId", "");
                            setCustomerQuery("");
                            clearErrors("customerId");
                          }}
                        >
                          {strings.sale.clearCustomer}
                        </button>
                      ) : null}
                    </div>
                    {selectedCustomer ? (
                      <p className="mt-2 text-small text-muted">
                        {fmt(strings.sale.customerOwes, {
                          amount: formatEtb(
                            selectedCustomer.balanceOwed,
                            locale,
                          ),
                        })}
                      </p>
                    ) : null}
                  </>
                )}
              </div>
            )}
          </section>

          <section
            aria-labelledby="sale-lines-heading"
            className="rounded-card border border-line bg-card p-4 md:p-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2
                  id="sale-lines-heading"
                  className="text-body font-bold text-ink"
                >
                  {strings.sale.linesTitle}
                </h2>
                <p className="mt-1 text-small text-muted">
                  {strings.sale.linesHint}
                </p>
              </div>
              <button
                type="button"
                className="min-h-touch rounded-control border border-primary/30 bg-primary-tint px-3 text-small font-bold text-primary"
                onClick={() => append(emptySaleLine())}
              >
                {strings.sale.addItem}
              </button>
            </div>

            <div className="mt-4 space-y-3">
              {fields.map((field, index) => {
                const line = values.lines[index] ?? emptySaleLine();
                const item = items.find(
                  (candidate) => candidate.id === line.itemId,
                );
                const unitNames = item ? unitsForItem(item) : [];
                const linePreview = preview.lines[index];
                const lineTotal =
                  linePreview?.cents !== null &&
                  linePreview?.cents !== undefined
                    ? formatCentsEtb(linePreview.cents, locale)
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
                const lastPrice = item
                  ? lastPriceForItem(activeLastPrices, item.id)
                  : null;
                const lastPriceUnit =
                  item && lastPrice
                    ? unitForLastPrice(item, lastPrice)
                    : null;
                const priceNote =
                  item &&
                  lastPrice &&
                  lastPriceUnit &&
                  (!line.unit || line.unit === lastPriceUnit)
                    ? lastPriceNote(item, lastPrice, strings)
                    : null;

                return (
                  <fieldset
                    key={field.id}
                    className="rounded-card border border-line bg-page/60 p-3 md:p-4"
                  >
                    <legend className="px-1 text-small font-semibold text-muted">
                      {fmt(strings.sale.lineLabel, { number: index + 1 })}
                    </legend>

                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <SearchPicker
                          inputId={`sale-item-${field.id}`}
                          label={strings.sale.itemLabel}
                          placeholder={strings.sale.itemPlaceholder}
                          query={line.itemQuery}
                          onQueryChange={(value) =>
                            handleItemQueryChange(index, value)
                          }
                          options={itemOptions}
                          selectedId={line.itemId}
                          onSelect={(option) =>
                            handleItemSelect(index, option)
                          }
                          emptyText={strings.sale.itemEmpty}
                          error={lineErrors?.itemId?.message}
                        />
                      </div>
                      {fields.length > 1 ? (
                        <button
                          type="button"
                          className="mt-7 min-h-touch rounded-control border border-line px-3 text-small font-semibold text-muted"
                          onClick={() => remove(index)}
                        >
                          {strings.sale.removeItem}
                        </button>
                      ) : null}
                    </div>

                    {item ? (
                      <>
                        <div className="mt-3 grid gap-3 sm:grid-cols-3">
                          <div>
                            <label
                              htmlFor={`sale-unit-${field.id}`}
                              className="block text-small font-semibold text-ink"
                            >
                              {strings.sale.unitLabel}
                            </label>
                            <select
                              id={`sale-unit-${field.id}`}
                              className="mt-1.5 h-12 w-full rounded-control border border-line bg-card px-3 text-body text-ink"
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
                            {lineErrors?.unit?.message ? (
                              <p className="mt-1.5 text-small text-danger">
                                {lineErrors.unit.message}
                              </p>
                            ) : null}
                          </div>

                          <div>
                            <label
                              htmlFor={`sale-quantity-${field.id}`}
                              className="block text-small font-semibold text-ink"
                            >
                              {strings.sale.quantityLabel}
                            </label>
                            <input
                              id={`sale-quantity-${field.id}`}
                              type="text"
                              inputMode="decimal"
                              autoComplete="off"
                              placeholder="0"
                              className="mt-1.5 h-12 w-full rounded-control border border-line bg-card px-3 text-body tabular-nums text-ink"
                              aria-invalid={
                                lineErrors?.quantity ? "true" : "false"
                              }
                              {...register(`lines.${index}.quantity`)}
                            />
                            {lineErrors?.quantity?.message ? (
                              <p className="mt-1.5 text-small text-danger">
                                {lineErrors.quantity.message}
                              </p>
                            ) : null}
                          </div>

                          <div>
                            <label
                              htmlFor={`sale-price-${field.id}`}
                              className="block text-small font-semibold text-ink"
                            >
                              {strings.sale.priceLabel}
                            </label>
                            <input
                              id={`sale-price-${field.id}`}
                              type="text"
                              inputMode="decimal"
                              autoComplete="off"
                              placeholder="0.00"
                              className="mt-1.5 h-12 w-full rounded-control border border-line bg-card px-3 text-body tabular-nums text-ink"
                              aria-invalid={
                                lineErrors?.unitPrice ? "true" : "false"
                              }
                              {...register(`lines.${index}.unitPrice`, {
                                onChange: () =>
                                  updateAutoPrice(field.id, null),
                              })}
                            />
                            {lineErrors?.unitPrice?.message ? (
                              <p className="mt-1.5 text-small text-danger">
                                {lineErrors.unitPrice.message}
                              </p>
                            ) : null}
                            {item && lastPriceLoading ? (
                              <p className="mt-1.5 text-small text-muted">
                                {strings.sale.lastPriceLoading}
                              </p>
                            ) : priceNote ? (
                              <p className="mt-1.5 text-small text-muted">
                                {priceNote}
                              </p>
                            ) : null}
                          </div>
                        </div>

                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                          {stockLeft !== null && line.unit ? (
                            <p
                              className={`text-small font-semibold ${
                                stockWarning
                                  ? "text-warning-text"
                                  : "text-muted"
                              }`}
                            >
                              {fmt(strings.sale.stockLeft, {
                                quantity: stockLeft,
                                unit: line.unit,
                              })}
                            </p>
                          ) : (
                            <span />
                          )}
                          <p className="text-small text-muted">
                            {strings.sale.lineTotal}
                            <span className="ml-2 text-body font-bold tabular-nums text-ink">
                              {lineTotal}
                            </span>
                          </p>
                        </div>
                      </>
                    ) : null}
                  </fieldset>
                );
              })}
            </div>
          </section>
        </div>

        <aside
          aria-labelledby="sale-summary-heading"
          className="rounded-card border border-line bg-card p-4 md:p-5 lg:sticky lg:top-8"
        >
          <h2
            id="sale-summary-heading"
            className="text-body font-bold text-ink"
          >
            {strings.sale.summary}
          </h2>

          <div className="mt-4 space-y-2 text-small">
            <div className="flex justify-between gap-3">
              <span className="text-muted">{strings.sale.saleType}</span>
              <span className="font-semibold text-ink">
                {saleType === SALE_TYPES.cash
                  ? strings.sale.cash
                  : strings.sale.credit}
              </span>
            </div>
            {saleType === SALE_TYPES.credit ? (
              <div className="flex justify-between gap-3">
                <span className="text-muted">{strings.sale.customerLabel}</span>
                <span className="text-right font-semibold text-ink">
                  {selectedCustomer?.name ?? "—"}
                </span>
              </div>
            ) : (
              <>
                <div className="flex justify-between gap-3">
                  <span className="text-muted">
                    {strings.sale.paymentMethodLabel}
                  </span>
                  <span className="text-right font-semibold text-ink">
                    {paymentMethodLabel(paymentMethod, strings)}
                  </span>
                </div>
                {paymentMethod !== "Cash" ? (
                  <div className="flex justify-between gap-3">
                    <span className="text-muted">
                      {strings.sale.receivingAccountLabel}
                    </span>
                    <span className="text-right font-semibold text-ink">
                      {selectedAccount
                        ? receivingAccountLabel(selectedAccount)
                        : "—"}
                    </span>
                  </div>
                ) : null}
              </>
            )}
            <div className="flex justify-between gap-3">
              <span className="text-muted">{strings.sale.linesTitle}</span>
              <span className="font-semibold text-ink">{lines}</span>
            </div>
          </div>

          <p className="mt-4 text-body font-semibold text-ink">{summary}</p>

          <div className="mt-4 flex items-end justify-between gap-3 border-t border-row pt-4">
            <span className="text-body font-semibold text-muted">
              {strings.sale.total}
            </span>
            <span className="text-stat font-bold tabular-nums text-ink">
              {total}
            </span>
          </div>

          {preview.stockWarnings.length > 0 ? (
            <div
              className="mt-4 rounded-control border border-warning-text/30 bg-warning-bg p-3 text-small text-warning-text"
              role="status"
            >
              <p className="font-semibold">{strings.sale.stockBelowZero}</p>
              <ul className="mt-1 space-y-0.5">
                {preview.stockWarnings.map((warning) => (
                  <li key={warning.item.id}>{warning.item.name}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {formError ? (
            <p className="mt-4 text-small text-danger" role="alert">
              {formError}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={saveDisabled}
            aria-busy={isSubmitting}
            className="mt-5 hidden min-h-touch w-full rounded-control bg-primary px-4 text-body font-bold text-white disabled:opacity-60 lg:flex lg:items-center lg:justify-center"
          >
            {saved
              ? strings.sale.saved
              : isSubmitting
                ? strings.sale.saving
                : strings.sale.save}
          </button>

          <p className="mt-3 text-small text-muted">{strings.sale.previewNote}</p>
        </aside>

        <div className="fixed inset-x-0 bottom-[49px] z-30 border-t border-line bg-card p-3 lg:hidden print:hidden">
          <div className="mx-auto flex max-w-3xl items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-small font-semibold text-muted">
                {strings.sale.total}
              </p>
              <p className="truncate text-body font-bold tabular-nums text-ink">
                {total}
              </p>
            </div>
            <button
              type="submit"
              disabled={saveDisabled}
              aria-busy={isSubmitting}
              className="min-h-touch rounded-control bg-primary px-6 text-body font-bold text-white disabled:opacity-60"
            >
              {saved
                ? strings.sale.saved
                : isSubmitting
                  ? strings.sale.saving
                  : strings.sale.save}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
