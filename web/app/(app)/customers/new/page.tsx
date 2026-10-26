import { NewCustomerForm } from "@/components/customers/new-customer-form";
import { CUSTOMER_CREATE_ROLES, ROLES } from "@/lib/roles";
import { requireSession } from "@/lib/server/session";

// One job: add a customer. Sales may add name and phone; only an Owner sees the limit.
// API calls: /api/auth/me via requireSession only; the form posts to our route handler.
export default async function NewCustomerPage() {
  const { user } = await requireSession(CUSTOMER_CREATE_ROLES);

  return <NewCustomerForm canSetCreditLimit={user.role === ROLES.owner} />;
}
