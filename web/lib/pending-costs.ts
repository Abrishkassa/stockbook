import type { PendingCostRow } from "@/lib/api/types";
import { strings } from "./strings";

const MONEY_2 = /^\d+(\.\d{1,2})?$/;

export type PendingCostValues = Record<string, string>;

export type PendingCostFailure = {
  row: PendingCostRow;
  message: string;
};

export type PendingCostSaveResult = {
  saved: PendingCostRow[];
  failed: PendingCostFailure[];
};

export function pendingCostInputs(rows: PendingCostRow[]): PendingCostValues {
  return Object.fromEntries(rows.map((row) => [row.id, ""]));
}

export function pendingCostIsValid(value: string): boolean {
  return MONEY_2.test(value.trim());
}

/**
 * Save each cost independently, so one rejected row never hides or discards the other
 * typed values. Empty fields are skipped instead of being sent as zero.
 */
export async function savePendingCosts(
  rows: PendingCostRow[],
  values: PendingCostValues,
  save: (row: PendingCostRow, cost: number, unit: string) => Promise<void>,
): Promise<PendingCostSaveResult> {
  const saved: PendingCostRow[] = [];
  const failed: PendingCostFailure[] = [];

  for (const row of rows) {
    const value = (values[row.id] ?? "").trim();
    if (value === "") continue;

    if (!pendingCostIsValid(value)) {
      failed.push({ row, message: strings.pendingCosts.invalidCost });
      continue;
    }

    const unit = row.unit ?? row.baseUnit ?? "";
    if (!unit) {
      failed.push({ row, message: strings.pendingCosts.saveError });
      continue;
    }

    try {
      await save(row, Number(value), unit);
      saved.push(row);
    } catch (error) {
      failed.push({
        row,
        message:
          error instanceof Error && error.message
            ? error.message
            : strings.pendingCosts.saveError,
      });
    }
  }

  return { saved, failed };
}
