import { PaymentForm } from "@/components/payments/payment-form";
import { OWNER_SALES_ACCOUNTANT, ROLES } from "@/lib/roles";
import { getAccounts } from "@/lib/server/accounts";
import { getCustomers } from "@/lib/server/customers";
import { requireSession } from "@/lib/server/session";

// One job: record money received and where it landed.
// API calls: /api/auth/me, GET /api/customers and GET /api/accounts.
export default async function NewPaymentPage() {
  const { token, user } = await requireSession(OWNER_SALES_ACCOUNTANT);
  const [customers, accounts] = await Promise.all([
    getCustomers(token),
    getAccounts(token),
  ]);

  const sales = user.role === ROLES.sales;
  return (
    <PaymentForm
      customers={customers}
      accounts={accounts}
      successHref={sales ? "/collections" : "/payments"}
      backHref={sales ? "/collections" : "/payments"}
    />
  );
}
