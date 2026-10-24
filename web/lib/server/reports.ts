import type { DailySummary } from "@/lib/api/types";
import { authedFetch } from "./backend";

export function getDailySummary(
  token: string,
  date: string,
): Promise<DailySummary> {
  return authedFetch<DailySummary>(
    `/api/reports/daily-summary?date=${encodeURIComponent(date)}`,
    token,
  );
}
