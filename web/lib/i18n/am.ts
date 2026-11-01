import type { DeepPartial, Strings } from "./types";

/**
 * Amharic translations.
 *
 * Phase 1 is intentionally empty except for the money suffix. Every missing key
 * falls back to English, so the app is fully usable while translation continues.
 * Add keys here only when the Amharic text has been reviewed.
 */
export const am = {
  money: {
    suffix: "ብር",
  },
} satisfies DeepPartial<Strings>;
