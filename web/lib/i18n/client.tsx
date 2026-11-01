"use client";

import { createContext, useContext, type ReactNode } from "react";
import { getStrings } from "./index";
import type { Locale, Strings } from "./types";

type I18nValue = {
  locale: Locale;
  strings: Strings;
};

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({
  locale,
  strings,
  children,
}: I18nValue & { children: ReactNode }) {
  return (
    <I18nContext.Provider value={{ locale, strings }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nValue {
  const value = useContext(I18nContext);
  if (value) return value;
  // Error boundaries can render outside the provider; English is the safe fallback.
  return { locale: "en", strings: getStrings("en") };
}

export function useStrings(): Strings {
  return useI18n().strings;
}
