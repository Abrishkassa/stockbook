import { getStrings } from "./i18n";
import type { Locale } from "./i18n/types";

/**
 * Quantities are stored as decimal strings in the form. This module converts them to
 * scaled integers before doing any arithmetic, mirroring the backend's decimal rules:
 * quantity 3 dp, unit price 4 dp, base quantity 3 dp, money 2 dp, rounding away from zero.
 */
const UNSIGNED_DECIMAL = /^(?:\d+|\d*\.\d+)$/;
const SIGNED_DECIMAL = /^-?(?:\d+|\d*\.\d+)$/;

function parseScaled(
  value: string,
  scale: number,
  allowNegative: boolean,
): bigint | null {
  const trimmed = value.trim();
  if (!(allowNegative ? SIGNED_DECIMAL : UNSIGNED_DECIMAL).test(trimmed)) {
    return null;
  }

  const negative = trimmed.startsWith("-");
  const unsigned = negative ? trimmed.slice(1) : trimmed;
  const [whole = "0", fraction = ""] = unsigned.split(".");
  if (fraction.length > scale) return null;

  const factor = 10n ** BigInt(scale);
  const scaled =
    BigInt(whole || "0") * factor +
    BigInt((fraction || "").padEnd(scale, "0") || "0");

  return negative ? -scaled : scaled;
}

export function parseQuantity(value: string): bigint | null {
  return parseScaled(value, 3, false);
}

export function parseUnitPrice(value: string): bigint | null {
  return parseScaled(value, 4, false);
}

export function parseBalance(value: number | string): bigint | null {
  const text = typeof value === "number" ? String(value) : value;
  return parseScaled(text, 3, true);
}

export function parseFactor(value: number | string): bigint | null {
  const text = typeof value === "number" ? String(value) : value;
  const parsed = parseScaled(text, 6, false);
  return parsed !== null && parsed > 0n ? parsed : null;
}

/** Divide and round to the nearest integer, moving a tie away from zero. */
export function divideRoundAwayFromZero(numerator: bigint, denominator: bigint) {
  if (denominator <= 0n) {
    throw new Error("The divisor must be positive.");
  }

  const negative = numerator < 0n;
  const absolute = negative ? -numerator : numerator;
  let quotient = absolute / denominator;
  const remainder = absolute % denominator;

  if (remainder * 2n >= denominator) {
    quotient += 1n;
  }

  return negative ? -quotient : quotient;
}

/** A line total in integer cents. Invalid input returns null. */
export function lineTotalCents(
  quantity: string,
  unitPrice: string,
): bigint | null {
  const quantityScaled = parseQuantity(quantity);
  const priceScaled = parseUnitPrice(unitPrice);
  if (quantityScaled === null || priceScaled === null) return null;

  // 3 dp quantity x 4 dp price = 7 dp. Divide by 10^5 to reach 2 dp money.
  return divideRoundAwayFromZero(quantityScaled * priceScaled, 100_000n);
}

/** Base-unit quantity in thousandths, rounded the same way as InvoiceLine.Create. */
export function baseQuantityMilli(
  quantity: string,
  factorToBase: number | string,
): bigint | null {
  const quantityScaled = parseQuantity(quantity);
  const factorScaled = parseFactor(factorToBase);
  if (quantityScaled === null || factorScaled === null) return null;

  // 3 dp x 6 dp = 9 dp. Divide by 10^6 to reach 3 dp.
  return divideRoundAwayFromZero(quantityScaled * factorScaled, 1_000_000n);
}

/**
 * Remaining stock in the selected unit, in thousandths. The invoice may have several
 * lines for one item, so callers pass the total requested base quantity for that item.
 */
export function stockLeftMilli(
  balance: number | string,
  requestedBaseMilli: bigint,
  factorToBase: number | string,
): bigint | null {
  const balanceMilli = parseBalance(balance);
  const factorScaled = parseFactor(factorToBase);
  if (balanceMilli === null || factorScaled === null) return null;

  return divideRoundAwayFromZero(
    (balanceMilli - requestedBaseMilli) * 1_000_000n,
    factorScaled,
  );
}

function groupThousands(whole: string): string {
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** Format a quantity stored at the given scale, trimming trailing decimal zeros. */
export function formatScaled(value: bigint, scale: number): string {
  const negative = value < 0n;
  const absolute = negative ? -value : value;
  const padded = absolute.toString().padStart(scale + 1, "0");
  const whole = padded.slice(0, -scale) || "0";
  const fraction = padded.slice(-scale).replace(/0+$/, "");
  const text = fraction ? `${groupThousands(whole)}.${fraction}` : groupThousands(whole);

  return negative ? `-${text}` : text;
}

export function formatQuantityMilli(value: bigint): string {
  return formatScaled(value, 3);
}

export function formatCentsAmount(cents: bigint): string {
  const negative = cents < 0n;
  const absolute = negative ? -cents : cents;
  const whole = (absolute / 100n).toString();
  const fraction = (absolute % 100n).toString().padStart(2, "0");

  return `${negative ? "-" : ""}${groupThousands(whole)}.${fraction}`;
}

export function formatCentsEtb(cents: bigint, locale: Locale = "en"): string {
  return `${formatCentsAmount(cents)} ${getStrings(locale).money.suffix}`;
}
