import {
  homePeriods,
  homeProfitQuery,
  settleHomeReports,
  type HomePeriods,
  type HomeRangeKey,
  type SettledHomeReports,
} from "@/lib/home";
import { ROLES } from "@/lib/roles";
import { getProfitReport } from "./reports";
import { requireSession } from "./session";

export type HomeReports = SettledHomeReports & {
  periods: HomePeriods;
};

/**
 * Owner-only Home data. requireSession redirects every other role before any report
 * is fetched. Promise.allSettled lets one failed period render as an error marker
 * without hiding the other one.
 */
export async function getHomeReports(range: HomeRangeKey): Promise<HomeReports> {
  const { token } = await requireSession([ROLES.owner]);
  const periods = homePeriods(range);
  const [current, previous] = await Promise.allSettled([
    getProfitReport(token, homeProfitQuery(periods.current)),
    getProfitReport(token, homeProfitQuery(periods.previous)),
  ] as const);

  return {
    periods,
    ...settleHomeReports(current, previous),
  };
}
