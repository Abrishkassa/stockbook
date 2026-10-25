import { strings } from "@/lib/strings";

/**
 * The backend does not expose the business name yet. Keep the fallback on the server so a
 * pilot can set BUSINESS_NAME without putting the value in browser code.
 */
export function getBusinessName(): string {
  return process.env.BUSINESS_NAME?.trim() || strings.businessNameFallback;
}
