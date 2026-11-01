import { isLocale, type Locale } from "./index";

/** The request body is untrusted: only exactly "en" or "am" is accepted. */
export function parseLocaleBody(body: unknown): Locale | null {
  if (typeof body !== "object" || body === null) return null;
  const value = (body as { locale?: unknown }).locale;
  return isLocale(value) ? value : null;
}
