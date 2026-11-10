import { CustomerForm } from "@/components/customers/customer-form";
import { OWNER_SALES, ROLES } from "@/lib/roles";
import { requireSession } from "@/lib/server/session";

// One job: register a customer before their first credit sale or payment.
// API calls: /api/auth/me and POST /api/customers.
export default async function NewCustomerPage() {
  const { user } = await requireSession(OWNER_SALES);

  return <CustomerForm canSetCreditLimit={user.role === ROLES.owner} />;
}
