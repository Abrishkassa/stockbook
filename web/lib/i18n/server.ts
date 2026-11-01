import { cache } from "react";
import { cookies } from "next/headers";
import {
  DEFAULT_LOCALE,
  getStrings,
  LOCALE_COOKIE,
  normalizeLocale,
  type Locale,
  type Strings,
} from "./index";

/** Read the locale cookie once per request. */
export const getLocale = cache(async (): Promise<Locale> => {
  const store = await cookies();
  return normalizeLocale(store.get(LOCALE_COOKIE)?.value);
});

export const getRequestI18n = cache(
  async (): Promise<{ locale: Locale; strings: Strings }> => {
    const locale = await getLocale();
    return { locale, strings: getStrings(locale) };
  },
);

/** Useful in server components that only need the English fallback. */
export function defaultStrings(): Strings {
  return getStrings(DEFAULT_LOCALE);
}
