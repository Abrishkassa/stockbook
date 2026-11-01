import { redirect } from "next/navigation";
import { RoleHome } from "@/components/role-home";
import { TodayScreen } from "@/components/today/today-screen";
import { addisDateRange, addisToday } from "@/lib/dates";
import { ALL_ROLES, ROLES } from "@/lib/roles";
import { getBusinessName } from "@/lib/server/business";
import { getCustomers } from "@/lib/server/customers";
import { UnauthorizedError } from "@/lib/server/errors";
import { getInvoices } from "@/lib/server/invoices";
import { getDailySummary } from "@/lib/server/reports";
import { requireSession } from "@/lib/server/session";
import { fmt } from "@/lib/i18n";
import { getRequestI18n } from "@/lib/i18n/server";
import {
  buildDayStrip,
  lastSaleFromInvoices,
  recentInvoices,
  todayFromResults,
} from "@/lib/today";

// One job: send each role to Today or to their next action.
// API calls: /api/auth/me, seven daily summaries, customers, and the 10 newest invoices.
export default async function HomePage() {
  const { strings, locale } = await getRequestI18n();
  const { token, user } = await requireSession(ALL_ROLES);

  if (user.role === ROLES.sales) {
    return (
      <RoleHome
        title={strings.roleHome.salesTitle}
        body={strings.roleHome.salesBody}
        actionLabel={strings.roleHome.salesAction}
        actionHref="/sale"
      />
    );
  }

  if (user.role === ROLES.warehouse) {
    return (
      <RoleHome
        title={strings.roleHome.warehouseTitle}
        body={strings.roleHome.warehouseBody}
        actionLabel={strings.roleHome.warehouseAction}
        actionHref="/stock/receive"
      />
    );
  }

  const date = addisToday();
  const dates = addisDateRange(date, 7);
  const [summaryResults, customers, invoices] = await Promise.all([
    Promise.allSettled(dates.map((day) => getDailySummary(token, day))),
    getCustomers(token),
    getInvoices(token, 10),
  ]).catch((error: unknown) => {
    if (error instanceof UnauthorizedError) {
      redirect("/api/session/expired");
    }
    throw error;
  });

  // A rejected summary stays as a dash in the strip. An expired session is different:
  // it still needs the session-expiry redirect even though allSettled swallowed the throw.
  const unauthorizedSummary = summaryResults.some(
    (result) =>
      result.status === "rejected" &&
      result.reason instanceof UnauthorizedError,
  );
  if (unauthorizedSummary) {
    redirect("/api/session/expired");
  }

  const summary = todayFromResults(dates, summaryResults);
  const days = buildDayStrip(dates, summaryResults);
  const topDebtors = customers
    .filter((customer) => customer.balanceOwed > 0)
    .sort((a, b) =>
      a.balanceOwed === b.balanceOwed
        ? 0
        : a.balanceOwed < b.balanceOwed
          ? 1
          : -1,
    )
    .slice(0, 3);
  const lastSale = lastSaleFromInvoices(invoices);

  return (
    <TodayScreen
      businessName={getBusinessName()}
      date={date}
      summary={summary}
      days={days}
      topDebtors={topDebtors}
      lastSale={lastSale}
      recentInvoices={recentInvoices(invoices, 5)}
      canSell={user.role === ROLES.owner}
    />
  );
}
