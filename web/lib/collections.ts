import type { CollectionSubmission } from "@/lib/api/types";
import { formatEtb } from "@/lib/money";
import { isAddisDay, type RawSearchParams } from "@/lib/history";
import { getStrings, fmt } from "@/lib/i18n";
import type { Locale, Strings } from "@/lib/i18n/types";

export type CollectionFilters = {
  from: string;
  to: string;
  userId: string;
};

export function readCollectionFilters(
  params: RawSearchParams,
): CollectionFilters {
  const first = (value: string | string[] | undefined) =>
    typeof value === "string" ? value : "";

  return {
    from: first(params.from),
    to: first(params.to),
    userId: first(params.userId),
  };
}

export function collectionRangeError(
  filters: CollectionFilters,
  strings: Strings = getStrings("en"),
): string | null {
  if (filters.from && !isAddisDay(filters.from)) {
    return strings.collections.fromAfterTo;
  }
  if (filters.to && !isAddisDay(filters.to)) {
    return strings.collections.fromAfterTo;
  }
  if (filters.from && filters.to && filters.from > filters.to) {
    return strings.collections.fromAfterTo;
  }
  return null;
}

export function buildCollectionPath(filters: CollectionFilters): string {
  const query = new URLSearchParams();
  if (filters.from) query.set("from", filters.from);
  if (filters.to) query.set("to", filters.to);
  if (filters.userId) query.set("userId", filters.userId);
  const text = query.toString();
  return text ? `/collections?${text}` : "/collections";
}

export function differenceText(
  amount: number,
  strings: Strings = getStrings("en"),
  locale: Locale = "en",
): string {
  if (amount > 0) {
    return fmt(strings.collections.differencePositive, {
      amount: formatEtb(amount, locale),
    });
  }
  if (amount < 0) {
    return fmt(strings.collections.differenceNegative, {
      amount: formatEtb(-amount, locale),
    });
  }
  return strings.collections.differenceEven;
}

export function differenceTone(amount: number): "success" | "warning" | "danger" {
  if (amount === 0) return "success";
  return amount > 0 ? "warning" : "danger";
}

export type CollectionPerson = {
  userId: string;
  userName: string;
};

export function peopleFromSubmissions(
  submissions: CollectionSubmission[],
  strings: Strings = getStrings("en"),
  locale: Locale = "en",
): CollectionPerson[] {
  const seen = new Map<string, string>();
  for (const submission of submissions) {
    if (!seen.has(submission.userId)) {
      seen.set(
        submission.userId,
        submission.userName ?? strings.collections.noCustomer,
      );
    }
  }
  return [...seen.entries()]
    .map(([userId, userName]) => ({ userId, userName }))
    .sort((a, b) => a.userName.localeCompare(b.userName, locale));
}

export function filterSubmissionsByPerson(
  submissions: CollectionSubmission[],
  userId: string,
): CollectionSubmission[] {
  if (!userId) return submissions;
  return submissions.filter((submission) => submission.userId === userId);
}
