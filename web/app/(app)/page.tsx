import { redirect } from "next/navigation";
import { RoleHome } from "@/components/role-home";
import { OwnerHome } from "@/components/today/owner-home";
import { parseHomeRange } from "@/components/today/owner-home-data";
import { TodayScreen } from "@/components/today/today-screen";
import { addisDateRange, addisToday } from "@/lib/dates";
import type { RawSearchParams } from "@/lib/history";
import { homePeriods, type SettledHomeReports } from "@/lib/home";
import { ALL_ROLES, ROLES } from "@/lib/roles";
import { getBusinessName } from "@/lib/server/business";
import { getCustomers } from "@/lib/server/customers";
import { UnauthorizedError } from "@/lib/server/errors";
import { getHomeReports } from "@/lib/server/home";
import { getInvoices } from "@/lib/server/invoices";
import { getDailySummary } from "@/lib/server/reports";
import { requireSession } from "@/lib/server/session";
import { strings } from "@/lib/strings";
import {
  buildDayStrip,
  lastSaleFromInvoices,
  recentInvoices,
  todayFromResults,
} from "@/lib/today";

type HomePageProps = {
  searchParams: Promise<RawSearchParams>;
};

function unauthorizedSettled(
  results: readonly PromiseSettledResult<unknown>[],
): boolean {
  return results.some(
    (result) =>
      result.status === "rejected" &&
      result.reason instanceof UnauthorizedError,
  );
}

// One job: send each role to Today or to their next action.
// Owner API calls: /api/auth/me, two profit reports, today's summary, customers and
// the 10 newest invoices. Accountant, Sales and Warehouse keep their existing Home.
export default async function HomePage({ searchParams }: HomePageProps) {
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
  const range = parseHomeRange((await searchParams).range);

  if (user.role === ROLES.owner) {
    const periods = homePeriods(range);
    const [reportsResult, summaryResult, customersResult, invoicesResult] =
      await Promise.allSettled([
        getHomeReports(range),
        getDailySummary(token, date),
        getCustomers(token),
        getInvoices(token, 10),
      ] as const);

    if (
      unauthorizedSettled([
        reportsResult,
        summaryResult,
        customersResult,
        invoicesResult,
      ])
    ) {
      redirect("/api/session/expired");
    }

    const reports: SettledHomeReports =
      reportsResult.status === "fulfilled"
        ? {
            current: reportsResult.value.current,
            previous: reportsResult.value.previous,
          }
        : {
            current: { status: "error" },
            previous: { status: "error" },
          };
    const summary =
      summaryResult.status === "fulfilled" ? summaryResult.value : null;
    const customers =
      customersResult.status === "fulfilled" ? customersResult.value : null;
    const invoices =
      invoicesResult.status === "fulfilled"
        ? recentInvoices(invoicesResult.value, 5)
        : null;

    return (
      <OwnerHome
        businessName={getBusinessName()}
        date={date}
        range={range}
        periods={periods}
        reports={reports}
        summary={summary}
        summaryFailed={summaryResult.status === "rejected"}
        customers={customers}
        invoices={invoices}
        invoicesFailed={invoicesResult.status === "rejected"}
        canSell
      />
    );
  }

  // Accountant Home is unchanged.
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
      canSell={false}
    />
  );
}
