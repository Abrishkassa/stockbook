import type {
  CreateReceiptRequest,
  ItemListItem,
  ReceiptLineRequest,
  Role,
} from "@/lib/api/types";
import { marginInfo, type MarginInfo } from "./margin";
import { formatQuantity } from "./quantity";
import { canReadCosts } from "./roles";
import { baseQuantityMilli, lineTotalCents, parseQuantity } from "./sale-math";
import { defaultUnitForItem } from "./sale-picker";
import { factorForUnit, unitsForItem } from "./sale";
import { strings } from "./strings";

const MONEY_2 = /^\d+(\.\d{1,2})?$/;

export type DeliveryLineValues = {
  itemId: string;
  quantity: string;
  unit: string;
  unitCost: string;
  sellingPrice: string;
  updatePrice: boolean;
};

export type DeliveryFormValues = {
  supplierName: string;
  documentRef: string;
  lines: DeliveryLineValues[];
};

export type DeliveryValidationIssue = {
  path: string;
  message: string;
};

export type DeliverySubmission = CreateReceiptRequest;

export type DeliveryValidationResult =
  | { ok: true; data: DeliverySubmission }
  | { ok: false; issues: DeliveryValidationIssue[] };

export type DeliveryLinePreview = {
  line: DeliveryLineValues;
  item: ItemListItem | null;
  quantityBase: string | null;
  totalCents: bigint | null;
  margin: MarginInfo | null;
};

export type DeliveryTotals = {
  totalCents: bigint;
  hasPendingCost: boolean;
  pendingCount: number;
};

export function emptyDeliveryForm(): DeliveryFormValues {
  return { supplierName: "", documentRef: "", lines: [] };
}

export function emptyDeliveryLine(item: ItemListItem): DeliveryLineValues {
  return {
    itemId: item.id,
    quantity: "",
    unit: defaultUnitForItem(item),
    unitCost: "",
    sellingPrice: "",
    updatePrice: false,
  };
}

export function deliveryFinancialFieldsVisible(role: Role): boolean {
  return canReadCosts(role);
}

/** One delivery line per product; adding the same product again keeps the first line. */
export function addDeliveryLine(
  lines: DeliveryLineValues[],
  item: ItemListItem,
): DeliveryLineValues[] {
  if (lines.some((line) => line.itemId === item.id)) return lines;
  return [...lines, emptyDeliveryLine(item)];
}

export function removeDeliveryLine(
  lines: DeliveryLineValues[],
  itemId: string,
): DeliveryLineValues[] {
  return lines.filter((line) => line.itemId !== itemId);
}

function moneyOrNull(value: string): number | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : Number(trimmed);
}

function moneyIssue(value: string): boolean {
  const trimmed = value.trim();
  return trimmed !== "" && !MONEY_2.test(trimmed);
}

export function validateDeliveryValues(
  values: DeliveryFormValues,
  items: ItemListItem[],
  canSetFinancials: boolean,
): DeliveryValidationResult {
  const issues: DeliveryValidationIssue[] = [];
  const itemById = new Map(items.map((item) => [item.id, item]));

  if (values.supplierName.trim().length > 200) {
    issues.push({
      path: "supplierName",
      message: strings.stock.delivery.validation.supplier,
    });
  }
  if (values.documentRef.trim().length > 100) {
    issues.push({
      path: "documentRef",
      message: strings.stock.delivery.validation.documentRef,
    });
  }
  if (values.lines.length === 0) {
    issues.push({
      path: "lines",
      message: strings.stock.delivery.validation.lineRequired,
    });
  }

  const submissions: ReceiptLineRequest[] = [];

  values.lines.forEach((line, index) => {
    const item = itemById.get(line.itemId);
    const field = `lines.${index}`;
    if (!item) {
      issues.push({
        path: `${field}.itemId`,
        message: strings.stock.delivery.validation.item,
      });
      return;
    }

    const unit = unitsForItem(item).find(
      (candidate) =>
        candidate.toLocaleLowerCase() === line.unit.trim().toLocaleLowerCase(),
    );
    if (!unit) {
      issues.push({
        path: `${field}.unit`,
        message: strings.stock.delivery.validation.unit,
      });
      return;
    }

    const quantity = parseQuantity(line.quantity);
    if (quantity === null) {
      issues.push({
        path: `${field}.quantity`,
        message: strings.stock.delivery.validation.quantity,
      });
      return;
    }
    if (quantity <= 0n) {
      issues.push({
        path: `${field}.quantity`,
        message: strings.stock.delivery.validation.quantityPositive,
      });
      return;
    }

    if (canSetFinancials && moneyIssue(line.unitCost)) {
      issues.push({
        path: `${field}.unitCost`,
        message: strings.stock.delivery.validation.unitCost,
      });
      return;
    }
    if (canSetFinancials && moneyIssue(line.sellingPrice)) {
      issues.push({
        path: `${field}.sellingPrice`,
        message: strings.stock.delivery.validation.sellingPrice,
      });
      return;
    }
    if (
      canSetFinancials &&
      line.updatePrice &&
      line.sellingPrice.trim() === ""
    ) {
      issues.push({
        path: `${field}.sellingPrice`,
        message: strings.stock.delivery.validation.sellingPriceRequired,
      });
      return;
    }

    submissions.push({
      itemId: item.id,
      quantity: Number(line.quantity.trim()),
      unit,
      unitCost: canSetFinancials ? moneyOrNull(line.unitCost) : null,
      sellingPrice: canSetFinancials ? moneyOrNull(line.sellingPrice) : null,
      updatePrice: canSetFinancials ? line.updatePrice : false,
    });
  });

  if (issues.length > 0) return { ok: false, issues };

  return {
    ok: true,
    data: {
      supplierName: values.supplierName.trim() || null,
      documentRef: values.documentRef.trim() || null,
      lines: submissions,
    },
  };
}

export function deliveryLinePreview(
  line: DeliveryLineValues,
  item: ItemListItem | null,
): DeliveryLinePreview {
  if (!item) {
    return {
      line,
      item,
      quantityBase: null,
      totalCents: null,
      margin: null,
    };
  }

  const factor = factorForUnit(item, line.unit);
  const base = factor === null ? null : baseQuantityMilli(line.quantity, factor);
  const total =
    line.unitCost.trim() === ""
      ? null
      : lineTotalCents(line.quantity, line.unitCost);
  const margin =
    line.unitCost.trim() === "" || line.sellingPrice.trim() === ""
      ? null
      : marginInfo(line.unitCost, line.sellingPrice);

  return {
    line,
    item,
    quantityBase:
      base === null ? null : `${formatQuantity(Number(base) / 1000)} ${item.baseUnit}`,
    totalCents: total,
    margin,
  };
}

export function deliveryTotals(
  values: DeliveryFormValues,
  items: ItemListItem[],
): DeliveryTotals {
  const itemById = new Map(items.map((item) => [item.id, item]));
  let totalCents = 0n;
  let pendingCount = 0;

  for (const line of values.lines) {
    const item = itemById.get(line.itemId);
    if (!item) continue;
    const preview = deliveryLinePreview(line, item);
    if (preview.totalCents === null) {
      pendingCount += 1;
    } else {
      totalCents += preview.totalCents;
    }
  }

  return {
    totalCents,
    hasPendingCost: pendingCount > 0,
    pendingCount,
  };
}
