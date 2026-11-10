import type { BinCardEntry, ItemListItem } from "@/lib/api/types";
import { formatQuantity } from "./quantity";
import { factorForUnit, unitsForItem } from "./sale";
import {
  baseQuantityMilli,
  formatQuantityMilli,
  parseBalance,
  parseFactor,
  parseQuantity,
} from "./sale-math";
import { strings } from "./strings";

export type ItemSellingUnitValues = {
  unitName: string;
  factorToBase: string;
};

export type ItemFormValues = {
  name: string;
  sku: string;
  baseUnit: string;
  reorderLevel: string;
  sellingUnits: ItemSellingUnitValues[];
};

export type ItemSubmission = {
  name: string;
  sku: string;
  baseUnit: string;
  reorderLevel: number;
  sellingUnits: {
    unitName: string;
    factorToBase: number;
  }[];
};

export type StockValidationIssue = {
  path: string;
  message: string;
};

const MONEY_2 = /^\d+(\.\d{1,2})?$/;

export type ItemValidationResult =
  | { ok: true; data: ItemSubmission }
  | { ok: false; issues: StockValidationIssue[] };

export function emptySellingUnit(): ItemSellingUnitValues {
  return { unitName: "", factorToBase: "" };
}

export function emptyItemForm(): ItemFormValues {
  return {
    name: "",
    sku: "",
    baseUnit: "",
    reorderLevel: "0",
    sellingUnits: [],
  };
}

export function itemToFormValues(item: ItemListItem): ItemFormValues {
  return {
    name: item.name,
    sku: item.sku ?? "",
    baseUnit: item.baseUnit,
    reorderLevel: String(item.reorderLevel),
    sellingUnits: item.sellingUnits.map((unit) => ({
      unitName: unit.unitName,
      factorToBase: String(unit.factorToBase),
    })),
  };
}

export function validateItemForm(values: ItemFormValues): ItemValidationResult {
  const issues: StockValidationIssue[] = [];
  const name = values.name.trim();
  const baseUnit = values.baseUnit.trim();
  const sku = values.sku.trim();

  if (!name) {
    issues.push({
      path: "name",
      message: strings.stock.itemForm.validation.name,
    });
  }
  if (!baseUnit) {
    issues.push({
      path: "baseUnit",
      message: strings.stock.itemForm.validation.baseUnit,
    });
  }

  const reorder = parseQuantity(values.reorderLevel);
  if (reorder === null) {
    issues.push({
      path: "reorderLevel",
      message: strings.stock.itemForm.validation.reorder,
    });
  }

  const sellingUnits: ItemSubmission["sellingUnits"] = [];
  const names = new Set<string>();

  values.sellingUnits.forEach((unit, index) => {
    const unitName = unit.unitName.trim();
    const factorText = unit.factorToBase.trim();
    if (!unitName && !factorText) return;

    if (!unitName) {
      issues.push({
        path: `sellingUnits.${index}.unitName`,
        message: strings.stock.itemForm.validation.unitName,
      });
    } else {
      const key = unitName.toLocaleLowerCase();
      if (baseUnit && key === baseUnit.toLocaleLowerCase()) {
        issues.push({
          path: `sellingUnits.${index}.unitName`,
          message: strings.stock.itemForm.validation.baseSame,
        });
      } else if (names.has(key)) {
        issues.push({
          path: `sellingUnits.${index}.unitName`,
          message: strings.stock.itemForm.validation.duplicate,
        });
      } else {
        names.add(key);
      }
    }

    const factor = parseFactor(unit.factorToBase);
    if (factor === null) {
      issues.push({
        path: `sellingUnits.${index}.factorToBase`,
        message: strings.stock.itemForm.validation.factor,
      });
    } else if (unitName) {
      sellingUnits.push({
        unitName,
        factorToBase: Number(unit.factorToBase),
      });
    }
  });

  if (issues.length > 0 || reorder === null) {
    return { ok: false, issues };
  }

  return {
    ok: true,
    data: {
      name,
      sku,
      baseUnit,
      reorderLevel: Number(values.reorderLevel),
      sellingUnits,
    },
  };
}

export function filterItems(
  items: ItemListItem[],
  query: string,
): ItemListItem[] {
  const wanted = query.trim().toLocaleLowerCase();
  if (!wanted) return items;

  return items.filter((item) => {
    const haystack = [
      item.name,
      item.sku ?? "",
      item.baseUnit,
      ...item.sellingUnits.map((unit) => unit.unitName),
    ]
      .join(" ")
      .toLocaleLowerCase();
    return haystack.includes(wanted);
  });
}

export function formatStockChange(value: number): string {
  if (value > 0) return `+${formatQuantity(value)}`;
  return formatQuantity(value);
}

export function binCardTypeLabel(type: number, change: number): string {
  if (type === 1) return strings.stock.detail.typeReceived;
  if (type === 2) return strings.stock.detail.typeSold;
  if (type === 3) {
    return change < 0
      ? strings.stock.detail.typeRemoved
      : strings.stock.detail.typeAdded;
  }
  if (type === 4) return strings.stock.detail.typeVoided;
  return strings.stock.detail.typeMovement;
}

export function sellingUnitText(
  item: ItemListItem,
  unit: ItemListItem["sellingUnits"][number],
): string {
  return strings.stock.sellingUnit(
    unit.unitName,
    formatQuantity(unit.factorToBase),
    item.baseUnit,
  );
}

export type ReceiveFormValues = {
  itemId: string;
  itemQuery: string;
  quantity: string;
  unit: string;
  supplierName: string;
  documentRef: string;
  unitCost: string;
  note: string;
};

export type ReceiveSubmission = {
  itemId: string;
  quantity: number;
  unit: string;
  supplierName?: string;
  documentRef?: string;
  unitCost?: number;
  note: string | null;
};

export type ReceiveValidationResult =
  | { ok: true; data: ReceiveSubmission }
  | { ok: false; issues: StockValidationIssue[] };

export function emptyReceiveForm(initial?: ItemListItem): ReceiveFormValues {
  return {
    itemId: initial?.id ?? "",
    itemQuery: initial?.name ?? "",
    quantity: "",
    unit: initial?.baseUnit ?? "",
    supplierName: "",
    documentRef: "",
    unitCost: "",
    note: "",
  };
}

export function validateReceiveValues(
  values: ReceiveFormValues,
  items: ItemListItem[],
): ReceiveValidationResult {
  const issues: StockValidationIssue[] = [];
  const item = items.find((candidate) => candidate.id === values.itemId);
  if (!item) {
    issues.push({
      path: "itemId",
      message: strings.stock.receive.validation.item,
    });
  }

  if (item && factorForUnit(item, values.unit) === null) {
    issues.push({
      path: "unit",
      message: strings.stock.receive.validation.unit,
    });
  }

  const quantity = parseQuantity(values.quantity);
  if (quantity === null) {
    issues.push({
      path: "quantity",
      message: strings.stock.receive.validation.quantity,
    });
  } else if (quantity <= 0n) {
    issues.push({
      path: "quantity",
      message: strings.stock.receive.validation.quantityPositive,
    });
  }

  const supplierName = values.supplierName.trim();
  if (supplierName.length > 200) {
    issues.push({
      path: "supplierName",
      message: strings.stock.receive.validation.supplier,
    });
  }

  const documentRef = values.documentRef.trim();
  if (documentRef.length > 100) {
    issues.push({
      path: "documentRef",
      message: strings.stock.receive.validation.documentRef,
    });
  }

  const unitCost = values.unitCost.trim();
  if (unitCost !== "" && !MONEY_2.test(unitCost)) {
    issues.push({
      path: "unitCost",
      message: strings.stock.receive.validation.unitCost,
    });
  }

  if (issues.length > 0 || !item || quantity === null) {
    return { ok: false, issues };
  }

  return {
    ok: true,
    data: {
      itemId: item.id,
      quantity: Number(values.quantity),
      unit: values.unit,
      ...(supplierName ? { supplierName } : {}),
      ...(documentRef ? { documentRef } : {}),
      ...(unitCost ? { unitCost: Number(unitCost) } : {}),
      note: values.note.trim() || null,
    },
  };
}

export type StockBalancePreview = {
  nowMilli: bigint;
  afterMilli: bigint;
};

export function buildReceivePreview(
  item: ItemListItem | undefined,
  quantity: string,
  unit: string,
): StockBalancePreview | null {
  if (!item) return null;
  const factor = factorForUnit(item, unit);
  const nowMilli = parseBalance(item.balance);
  const receivedMilli =
    factor === null ? null : baseQuantityMilli(quantity, factor);
  if (factor === null || nowMilli === null || receivedMilli === null) {
    return null;
  }

  return { nowMilli, afterMilli: nowMilli + receivedMilli };
}

export type AdjustDirection = "add" | "remove";

export type AdjustFormValues = {
  itemId: string;
  itemQuery: string;
  direction: AdjustDirection;
  quantity: string;
  unit: string;
  reason: string;
};

export type AdjustSubmission = {
  itemId: string;
  quantity: number;
  unit: string;
  reason: string;
};

export type AdjustValidationResult =
  | { ok: true; data: AdjustSubmission }
  | { ok: false; issues: StockValidationIssue[] };

export function emptyAdjustForm(initial?: ItemListItem): AdjustFormValues {
  return {
    itemId: initial?.id ?? "",
    itemQuery: initial?.name ?? "",
    direction: "add",
    quantity: "",
    unit: initial?.baseUnit ?? "",
    reason: "",
  };
}

export type AdjustStockLimit = {
  availableMilli: bigint;
  message: string;
};

/** A removal larger than the current balance, with the inline "Only X available" copy. */
export function adjustStockLimit(
  item: ItemListItem | undefined,
  quantity: string,
  unit: string,
  direction: AdjustDirection,
): AdjustStockLimit | null {
  if (!item || direction !== "remove") return null;

  const balance = parseBalance(item.balance);
  const factor = factorForUnit(item, unit);
  const requested =
    factor === null ? null : baseQuantityMilli(quantity, factor);
  if (balance === null || requested === null || requested <= balance) {
    return null;
  }

  return {
    availableMilli: balance,
    message: strings.stock.adjust.onlyAvailable(
      formatQuantityMilli(balance),
      item.baseUnit,
    ),
  };
}

export function validateAdjustValues(
  values: AdjustFormValues,
  items: ItemListItem[],
): AdjustValidationResult {
  const issues: StockValidationIssue[] = [];
  const item = items.find((candidate) => candidate.id === values.itemId);
  if (!item) {
    issues.push({
      path: "itemId",
      message: strings.stock.adjust.validation.item,
    });
  }

  if (item && factorForUnit(item, values.unit) === null) {
    issues.push({
      path: "unit",
      message: strings.stock.adjust.validation.unit,
    });
  }

  const quantity = parseQuantity(values.quantity);
  if (quantity === null) {
    issues.push({
      path: "quantity",
      message: strings.stock.adjust.validation.quantity,
    });
  } else if (quantity <= 0n) {
    issues.push({
      path: "quantity",
      message: strings.stock.adjust.validation.quantityPositive,
    });
  } else {
    const limit = adjustStockLimit(item, values.quantity, values.unit, values.direction);
    if (limit) {
      issues.push({ path: "quantity", message: limit.message });
    }
  }

  const reason = values.reason.trim();
  if (!reason) {
    issues.push({
      path: "reason",
      message: strings.stock.adjust.validation.reason,
    });
  }

  if (issues.length > 0 || !item || quantity === null) {
    return { ok: false, issues };
  }

  const signed = Number(values.quantity);
  return {
    ok: true,
    data: {
      itemId: item.id,
      quantity: values.direction === "remove" ? -signed : signed,
      unit: values.unit,
      reason,
    },
  };
}

export function buildAdjustPreview(
  item: ItemListItem | undefined,
  quantity: string,
  unit: string,
  direction: AdjustDirection,
): StockBalancePreview | null {
  if (!item) return null;
  const factor = factorForUnit(item, unit);
  const nowMilli = parseBalance(item.balance);
  const changedMilli =
    factor === null ? null : baseQuantityMilli(quantity, factor);
  if (factor === null || nowMilli === null || changedMilli === null) {
    return null;
  }

  const afterMilli =
    direction === "remove"
      ? nowMilli - changedMilli
      : nowMilli + changedMilli;

  return {
    nowMilli,
    afterMilli: afterMilli < 0n ? 0n : afterMilli,
  };
}

/** The unit choices for one item, used by the receive and adjust forms. */
export function stockUnits(item: ItemListItem | undefined): string[] {
  return item ? unitsForItem(item) : [];
}

/** Type guard for a valid bin-card row before rendering a label. */
export function isBinCardEntry(value: BinCardEntry): boolean {
  return (
    typeof value.date === "string" &&
    typeof value.type === "number" &&
    Number.isFinite(value.change) &&
    Number.isFinite(value.runningBalance)
  );
}
