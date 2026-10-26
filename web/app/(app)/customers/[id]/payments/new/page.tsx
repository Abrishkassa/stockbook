import { redirect } from "next/navigation";
import { CustomerNotFound } from "@/components/customers/customer-not-found";
import { PaymentForm } from "@/components/customers/payment-form";
import { CUSTOMER_LEDGER_ROLES } from "@/lib/roles";
import { ApiRequestError } from "@/lib/server/backend";
import { getCustomerLedger } from "@/lib/server/customers";
import { UnauthorizedError } from "@/lib/server/errors";
import { requireSession } from "@/lib/server/session";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type PaymentPageProps = {
  params: Promise<{ id: string }>;
};

// One job: record money received without a date field or client-side totals.
// API calls: /api/auth/me and GET /api/customers/{id}/ledger (name and current balance).
// The ledger response is reused so opening the form does not add a second customer call.
export default async function RecordPaymentPage({ params }: PaymentPageProps) {
  const { id } = await params;
  const { token } = await requireSession(CUSTOMER_LEDGER_ROLES);

  if (!UUID.test(id)) {
    return <CustomerNotFound />;
  }

  let ledger;
  try {
    ledger = await getCustomerLedger(token, id);
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      redirect("/api/session/expired");
    }
    if (error instanceof ApiRequestError && error.status === 404) {
      return <CustomerNotFound />;
    }
    throw error;
  }

  return (
    <PaymentForm
      customerId={ledger.customer.id}
      customerName={ledger.customer.name}
      balance={ledger.balance}
    />
  );
}
