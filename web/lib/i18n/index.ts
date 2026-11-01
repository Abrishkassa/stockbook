import { am } from "./am";
import { en } from "./en";
import type { Locale, Strings } from "./types";

export type { Locale, Strings } from "./types";

export const LOCALE_COOKIE = "stockbook_lang";
export const DEFAULT_LOCALE: Locale = "en";
export const LOCALES: readonly Locale[] = ["en", "am"];

/** Cookie values are untrusted input. Anything other than "am" is English. */
export function normalizeLocale(value: string | null | undefined): Locale {
  return value === "am" ? "am" : "en";
}

export function isLocale(value: unknown): value is Locale {
  return value === "en" || value === "am";
}

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function merge(base: UnknownRecord, override: UnknownRecord): UnknownRecord {
  const result: UnknownRecord = { ...base };

  for (const [key, value] of Object.entries(override)) {
    if (value === undefined) continue;
    const current = result[key];
    result[key] =
      isRecord(value) && isRecord(current)
        ? merge(current, value)
        : value;
  }

  return result;
}

// Built once at module load: the dictionary is immutable for the process lifetime.
const amStrings = merge(
  en as unknown as UnknownRecord,
  am as unknown as UnknownRecord,
) as unknown as Strings;

export function getStrings(locale: Locale): Strings {
  return locale === "am" ? amStrings : en;
}

/**
 * Replace named placeholders such as {count}. Translators may reorder them freely.
 * An unknown placeholder is left visible so a missing value is easy to spot in review.
 */
export function fmt(
  template: string,
  values: Record<string, string | number>,
): string {
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key: string) => {
    const value = values[key];
    return value === undefined ? match : String(value);
  });
}
