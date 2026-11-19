import type { DailySummary, ProfitReport } from "@/lib/api/types";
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

export function getProfitReport(
  token: string,
  query: string,
): Promise<ProfitReport> {
  return authedFetch<ProfitReport>(`/api/reports/profit?${query}`, token);
}
