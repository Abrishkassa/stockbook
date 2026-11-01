import { getStrings, type Locale } from "./i18n";

type MoneyValue = number | string;

type ParsedMoney = {
  negative: boolean;
  whole: string;
  fraction: string;
};

function parseMoney(value: MoneyValue): ParsedMoney {
  const raw =
    typeof value === "number"
      ? Number.isFinite(value)
        ? value.toString()
        : ""
      : value.trim();
  const match = /^(-)?(\d+)(?:\.(\d+))?$/.exec(raw);

  if (!match) {
    throw new Error(`Invalid money value: ${String(value)}`);
  }

  return {
    negative: Boolean(match[1]),
    whole: match[2],
    fraction: (match[3] ?? "").padEnd(2, "0").slice(0, 2),
  };
}

function groupThousands(whole: string): string {
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function toCents(value: MoneyValue): bigint {
  const { negative, whole, fraction } = parseMoney(value);
  const cents = BigInt(whole) * 100n + BigInt(fraction);
  return negative ? -cents : cents;
}

export function formatEtbAmount(value: MoneyValue): string {
  const { negative, whole, fraction } = parseMoney(value);
  return `${negative ? "-" : ""}${groupThousands(whole)}.${fraction}`;
}

/**
 * Money keeps Western digits and thousands separators in every language. Only the
 * suffix changes, so "12,000.00 ETB" becomes "12,000.00 ብር".
 */
export function formatEtb(value: MoneyValue, locale: Locale = "en"): string {
  return `${formatEtbAmount(value)} ${getStrings(locale).money.suffix}`;
}

/**
 * Adds money as integer cents. Values are parsed independently, so a display-only sum such
 * as 0.1 + 0.2 becomes 0.30 instead of 0.30000000000000004.
 */
export function sumEtb(...values: MoneyValue[]): string {
  return `${sumEtbAmount(...values)} ETB`;
}

export function sumEtbFor(locale: Locale, ...values: MoneyValue[]): string {
  return `${sumEtbAmount(...values)} ${getStrings(locale).money.suffix}`;
}

function sumEtbAmount(...values: MoneyValue[]): string {
  const total = values.reduce((sum, value) => sum + toCents(value), 0n);
  const negative = total < 0n;
  const absolute = negative ? -total : total;
  const whole = (absolute / 100n).toString();
  const fraction = (absolute % 100n).toString().padStart(2, "0");

  return `${negative ? "-" : ""}${groupThousands(whole)}.${fraction}`;
}
