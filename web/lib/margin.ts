import { divideRoundAwayFromZero, parseUnitPrice } from "./sale-math";

export type MarginTone = "normal" | "warning" | "danger";

export type MarginInfo = {
  percent: number;
  text: string;
  tone: MarginTone;
};

type MoneyValue = number | string;

/**
 * Margin is gross profit as a share of the selling price, because the owner reads
 * "margin 24%" beside the price they typed. A missing cost has no margin at all.
 */
export function marginPercent(
  cost: MoneyValue | null | undefined,
  price: MoneyValue | null | undefined,
): number | null {
  if (cost === null || cost === undefined || price === null || price === undefined) {
    return null;
  }

  const costScaled = parseUnitPrice(String(cost));
  const priceScaled = parseUnitPrice(String(price));
  if (costScaled === null || priceScaled === null || priceScaled <= 0n) {
    return null;
  }

  const hundredths = divideRoundAwayFromZero(
    (priceScaled - costScaled) * 10_000n,
    priceScaled,
  );
  return Number(hundredths) / 100;
}

export function marginTone(percent: number | null): MarginTone {
  if (percent === null) return "warning";
  if (percent < 0) return "danger";
  if (percent < 5) return "warning";
  return "normal";
}

export function formatMarginPercent(percent: number | null): string {
  if (percent === null || !Number.isFinite(percent)) return "—";
  return `${Math.round(percent)}%`;
}

/** One value the receive line and the price table can share. */
export function marginInfo(
  cost: MoneyValue | null | undefined,
  price: MoneyValue | null | undefined,
): MarginInfo | null {
  const percent = marginPercent(cost, price);
  if (percent === null) return null;
  return {
    percent,
    text: formatMarginPercent(percent),
    tone: marginTone(percent),
  };
}
