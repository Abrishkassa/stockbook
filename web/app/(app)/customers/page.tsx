import { redirect } from "next/navigation";
import { CustomerListScreen } from "@/components/customers/customer-list-screen";
import {
  CUSTOMER_LIST_ROLES,
  canCreateCustomer,
  canViewCustomerLedger,
} from "@/lib/roles";
import { getCustomers } from "@/lib/server/customers";
import { UnauthorizedError } from "@/lib/server/errors";
import { requireSession } from "@/lib/server/session";

// One job: show who owes money and how late, and open a ledger or a new customer.
// API calls: /api/auth/me via requireSession, then GET /api/customers.
export default async function CustomersPage() {
  const { token, user } = await requireSession(CUSTOMER_LIST_ROLES);

  let customers;
  try {
    customers = await getCustomers(token);
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      redirect("/api/session/expired");
    }
    throw error;
  }

  return (
    <CustomerListScreen
      customers={customers}
      canCreate={canCreateCustomer(user.role)}
      canViewLedger={canViewCustomerLedger(user.role)}
    />
  );
}
