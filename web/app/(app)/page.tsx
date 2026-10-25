import { redirect } from "next/navigation";
import { RoleHome } from "@/components/role-home";
import { TodayScreen } from "@/components/today/today-screen";
import { addisToday } from "@/lib/dates";
import { ALL_ROLES, ROLES } from "@/lib/roles";
import { getBusinessName } from "@/lib/server/business";
import { getCustomers } from "@/lib/server/customers";
import { UnauthorizedError } from "@/lib/server/errors";
import { getDailySummary } from "@/lib/server/reports";
import { requireSession } from "@/lib/server/session";
import { strings } from "@/lib/strings";

// One job: send each role to Today or to their next action.
// API calls: /api/auth/me, plus the daily summary and customer list for Owner/Accountant.
export default async function HomePage() {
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
        actionHref="/stock"
      />
    );
  }

  const date = addisToday();
  const [summary, customers] = await Promise.all([
    getDailySummary(token, date),
    getCustomers(token),
  ]).catch((error: unknown) => {
    if (error instanceof UnauthorizedError) {
      redirect("/api/session/expired");
    }
    throw error;
  });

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

  return (
    <TodayScreen
      businessName={getBusinessName()}
      summary={summary}
      topDebtors={topDebtors}
    />
  );
}
