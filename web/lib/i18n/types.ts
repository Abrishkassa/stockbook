import type { en } from "./en";

/**
 * The English dictionary is the source of truth. Every language must provide the
 * same keys, so a missing translation is a type error rather than a runtime blank.
 */
export type Strings = typeof en;

export type Locale = "en" | "am";

/** A translation file may be partial: missing keys fall back to English. */
export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends string ? string : DeepPartial<T[K]>;
};
