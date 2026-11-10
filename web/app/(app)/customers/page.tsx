import { redirect } from "next/navigation";
import { CustomerList } from "@/components/customers/customer-list";
import type { CustomerSummary } from "@/lib/api/types";
import { OWNER_SALES_ACCOUNTANT, ROLES } from "@/lib/roles";
import { ApiRequestError } from "@/lib/server/backend";
import { getCustomers } from "@/lib/server/customers";
import { UnauthorizedError } from "@/lib/server/errors";
import { requireSession } from "@/lib/server/session";

// One job: show who owes money and who can open the full statement.
// API calls: /api/auth/me and GET /api/customers.
export default async function CustomersPage() {
  const { token, user } = await requireSession(OWNER_SALES_ACCOUNTANT);

  let customers: CustomerSummary[];
  try {
    customers = await getCustomers(token);
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      redirect("/api/session/expired");
    }
    if (error instanceof ApiRequestError && error.status === 403) {
      redirect("/forbidden");
    }
    throw error;
  }

  return (
    <CustomerList
      customers={customers}
      canOpenLedger={
        user.role === ROLES.owner || user.role === ROLES.accountant
      }
      canCreate={user.role === ROLES.owner || user.role === ROLES.sales}
    />
  );
}
