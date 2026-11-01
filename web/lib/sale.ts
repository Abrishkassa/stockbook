import type {
  CustomerSummary,
  InvoicePaymentMethod,
  ItemListItem,
  LastPrice,
  ReceivingAccount,
} from "@/lib/api/types";
import { formatEtbAmount } from "./money";
import {
  INVOICE_PAYMENT_METHODS,
  cleanReference,
  validateReceiptChoice,
} from "./payment-methods";
import { getStrings, fmt } from "./i18n";
import type { Strings } from "./i18n/types";
import {
  baseQuantityMilli,
  lineTotalCents,
  parseBalance,
  parseQuantity,
  parseUnitPrice,
  stockLeftMilli,
} from "./sale-math";

export const SALE_TYPES = {
  cash: "Cash",
  credit: "Credit",
} as const;

export type SaleType = (typeof SALE_TYPES)[keyof typeof SALE_TYPES];

export type SaleLineValues = {
  itemId: string;
  itemQuery: string;
  unit: string;
  quantity: string;
  unitPrice: string;
};

export type SaleFormValues = {
  type: SaleType;
  customerId: string;
  paymentMethod?: InvoicePaymentMethod;
  receivingAccountId?: string;
  paymentReference?: string;
  lines: SaleLineValues[];
};

export function emptySaleLine(): SaleLineValues {
  return {
    itemId: "",
    itemQuery: "",
    unit: "",
    quantity: "",
    unitPrice: "",
  };
}

export type SaleValidationIssue = {
  /** RHF-compatible path, for example "lines.0.quantity". */
  path: string;
  message: string;
};

export type SaleSubmission = {
  type: SaleType;
  customerId: string | null;
  paymentMethod: InvoicePaymentMethod | null;
  receivingAccountId: string | null;
  paymentReference: string | null;
  lines: {
    itemId: string;
    unit: string;
    quantity: number;
    unitPrice: number;
  }[];
};

export type SaleValidationResult =
  | { ok: true; data: SaleSubmission }
  | { ok: false; issues: SaleValidationIssue[] };

export function unitsForItem(item: ItemListItem): string[] {
  const units = [item.baseUnit, ...item.sellingUnits.map((unit) => unit.unitName)];
  const seen = new Set<string>();
  return units.filter((unit) => {
    const key = unit.trim().toLocaleLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function factorForUnit(
  item: ItemListItem,
  unitName: string,
): number | null {
  const wanted = unitName.trim().toLocaleLowerCase();
  if (wanted === item.baseUnit.trim().toLocaleLowerCase()) return 1;

  const match = item.sellingUnits.find(
    (unit) => unit.unitName.trim().toLocaleLowerCase() === wanted,
  );
  return match?.factorToBase ?? null;
}

/** Canonical unit name from the item so a historical price can still be applied today. */
export function unitForLastPrice(
  item: ItemListItem,
  price: LastPrice,
): string | null {
  const wanted = price.unitName.trim().toLocaleLowerCase();
  return (
    unitsForItem(item).find(
      (unit) => unit.trim().toLocaleLowerCase() === wanted,
    ) ?? null
  );
}

export function lastPriceForItem(
  prices: readonly LastPrice[],
  itemId: string,
): LastPrice | null {
  return prices.find((price) => price.itemId === itemId) ?? null;
}

/**
 * The muted note under the price field. It only appears when the item still sells in the
 * unit recorded on that old line, so the owner never sees a per-bag price beside a per-kg
 * field.
 */
export function lastPriceNote(
  item: ItemListItem,
  price: LastPrice,
  strings: Strings = getStrings("en"),
): string | null {
  const unit = unitForLastPrice(item, price);
  if (!unit) return null;

  const amount = formatEtbAmount(price.unitPrice);
  return price.forCustomer
    ? fmt(strings.sale.lastPriceForCustomer, { amount, unit })
    : fmt(strings.sale.lastPriceAnyone, { amount, unit });
}

export function priceInputValue(price: LastPrice): string {
  return String(price.unitPrice);
}

export type LastPriceSuggestion = {
  unit: string;
  unitPrice: string;
};

/** The editable unit and price a new line should start with, or null if unavailable. */
export function lastPriceSuggestion(
  item: ItemListItem,
  price: LastPrice,
): LastPriceSuggestion | null {
  const unit = unitForLastPrice(item, price);
  if (!unit) return null;

  return { unit, unitPrice: priceInputValue(price) };
}

export function validateSaleValues(
  values: SaleFormValues,
  items: ItemListItem[],
  customers: CustomerSummary[],
  accounts: ReceivingAccount[] = [],
  strings: Strings = getStrings("en"),
): SaleValidationResult {
  const issues: SaleValidationIssue[] = [];
  const itemById = new Map(items.map((item) => [item.id, item]));

  if (values.type !== SALE_TYPES.cash && values.type !== SALE_TYPES.credit) {
    issues.push({ path: "type", message: strings.sale.validation.type });
  }

  if (values.type === SALE_TYPES.credit) {
    if (!values.customerId) {
      issues.push({
        path: "customerId",
        message: strings.sale.validation.customerRequired,
      });
    } else if (!customers.some((customer) => customer.id === values.customerId)) {
      issues.push({
        path: "customerId",
        message: strings.sale.validation.customerRequired,
      });
    }
  }

  const paymentMethod = values.paymentMethod ?? "Cash";
  if (
    values.type === SALE_TYPES.cash &&
    !INVOICE_PAYMENT_METHODS.includes(paymentMethod)
  ) {
    issues.push({
      path: "paymentMethod",
      message: strings.sale.validation.paymentMethod,
    });
  } else if (values.type === SALE_TYPES.cash) {
    for (const issue of validateReceiptChoice(
      paymentMethod,
      values.receivingAccountId ?? "",
      values.paymentReference ?? "",
      accounts,
      {
        method: strings.sale.validation.paymentMethod,
        account: strings.sale.validation.receivingAccount,
        reference: strings.sale.validation.paymentReference,
        referenceLength: strings.payments.newPayment.validation.referenceLength,
      },
    )) {
      issues.push({
        path:
          issue.field === "reference"
            ? "paymentReference"
            : issue.field === "receivingAccountId"
              ? "receivingAccountId"
              : "paymentMethod",
        message: issue.message,
      });
    }
  }

  if (values.lines.length === 0) {
    issues.push({ path: "lines", message: strings.sale.validation.lineRequired });
  }

  const payloadLines: SaleSubmission["lines"] = [];

  values.lines.forEach((line, index) => {
    const path = (field: keyof SaleLineValues) => `lines.${index}.${field}`;
    const item = itemById.get(line.itemId);
    if (!item) {
      issues.push({
        path: path("itemId"),
        message: strings.sale.validation.itemRequired,
      });
    }

    if (item && !factorForUnit(item, line.unit)) {
      issues.push({
        path: path("unit"),
        message: strings.sale.validation.unitRequired,
      });
    }

    const quantityScaled = parseQuantity(line.quantity);
    if (quantityScaled === null) {
      issues.push({
        path: path("quantity"),
        message: strings.sale.validation.quantity,
      });
    } else if (quantityScaled <= 0n) {
      issues.push({
        path: path("quantity"),
        message: strings.sale.validation.quantityPositive,
      });
    }

    const priceScaled = parseUnitPrice(line.unitPrice);
    if (priceScaled === null) {
      issues.push({
        path: path("unitPrice"),
        message: strings.sale.validation.unitPrice,
      });
    }

    if (
      item &&
      quantityScaled !== null &&
      quantityScaled > 0n &&
      priceScaled !== null
    ) {
      payloadLines.push({
        itemId: item.id,
        unit: line.unit,
        quantity: Number(line.quantity),
        unitPrice: Number(line.unitPrice),
      });
    }
  });

  if (issues.length > 0) {
    return { ok: false, issues };
  }

  const isCash = values.type === SALE_TYPES.cash;
  return {
    ok: true,
    data: {
      type: values.type,
      customerId: isCash ? null : values.customerId,
      paymentMethod: isCash ? paymentMethod : null,
      receivingAccountId: isCash
        ? paymentMethod === "Cash"
          ? null
          : values.receivingAccountId?.trim() || null
        : null,
      paymentReference: isCash
        ? cleanReference(values.paymentReference ?? "")
        : null,
      lines: payloadLines,
    },
  };
}

export type SaleLinePreview = {
  cents: bigint | null;
  requestedBaseMilli: bigint | null;
  stockLeftMilli: bigint | null;
};

export type SaleStockWarning = {
  item: ItemListItem;
  requestedBaseMilli: bigint;
};

export type SalePreview = {
  lines: SaleLinePreview[];
  totalCents: bigint;
  requestedByItem: Map<string, bigint>;
  stockWarnings: SaleStockWarning[];
  completeLines: number;
};

/**
 * Build every client-side number from the form. None of this is sent to the server;
 * the saved invoice is always reloaded from GET /api/invoices/{id}.
 */
export function buildSalePreview(
  values: SaleFormValues,
  items: ItemListItem[],
): SalePreview {
  const itemById = new Map(items.map((item) => [item.id, item]));
  const requestedByItem = new Map<string, bigint>();
  const previews: SaleLinePreview[] = values.lines.map((line) => {
    const item = itemById.get(line.itemId);
    const factor = item ? factorForUnit(item, line.unit) : null;
    const cents = lineTotalCents(line.quantity, line.unitPrice);
    const base =
      item && factor !== null
        ? baseQuantityMilli(line.quantity, factor)
        : null;

    if (item && base !== null) {
      requestedByItem.set(
        item.id,
        (requestedByItem.get(item.id) ?? 0n) + base,
      );
    }

    return {
      cents,
      requestedBaseMilli: base,
      stockLeftMilli: null,
    };
  });

  let totalCents = 0n;
  let completeLines = 0;
  previews.forEach((preview) => {
    if (preview.cents !== null) totalCents += preview.cents;
    if (preview.cents !== null && preview.requestedBaseMilli !== null) {
      completeLines += 1;
    }
  });

  previews.forEach((preview, index) => {
    const line = values.lines[index];
    const item = itemById.get(line.itemId);
    const factor = item ? factorForUnit(item, line.unit) : null;
    if (!item || factor === null || preview.requestedBaseMilli === null) return;

    const requested = requestedByItem.get(item.id);
    if (requested === undefined) return;

    preview.stockLeftMilli = stockLeftMilli(item.balance, requested, factor);
  });

  const stockWarnings: SaleStockWarning[] = [];
  requestedByItem.forEach((requested, itemId) => {
    const item = itemById.get(itemId);
    if (!item) return;
    const balance = parseBalance(item.balance);
    if (balance !== null && balance - requested < 0n) {
      stockWarnings.push({ item, requestedBaseMilli: requested });
    }
  });

  return {
    lines: previews,
    totalCents,
    requestedByItem,
    stockWarnings,
    completeLines,
  };
}
