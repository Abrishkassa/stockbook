import { redirect } from "next/navigation";
import { CustomerNotFound } from "@/components/customers/customer-not-found";
import { LedgerScreen } from "@/components/customers/ledger-screen";
import type { PaymentResponse } from "@/lib/api/types";
import { CUSTOMER_LEDGER_ROLES } from "@/lib/roles";
import { ApiRequestError } from "@/lib/server/backend";
import { getCustomerLedger } from "@/lib/server/customers";
import { UnauthorizedError } from "@/lib/server/errors";
import { getPayment } from "@/lib/server/payments";
import { requireSession } from "@/lib/server/session";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type LedgerPageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

// One job: explain this customer's balance, how old the debt is, and what happened.
// API calls: /api/auth/me, GET /api/customers/{id}/ledger, and after a save
// GET /api/payments/{id} so the confirmation shows the server's stored numbers.
export default async function CustomerLedgerPage({
  params,
  searchParams,
}: LedgerPageProps) {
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

  const saved = (await searchParams).saved;
  const savedId = typeof saved === "string" && UUID.test(saved) ? saved : null;

  let savedPayment: PaymentResponse | null = null;
  let savedFallback = savedId !== null;

  if (savedId) {
    try {
      const payment = await getPayment(token, savedId);
      // Only confirm a payment that belongs to the customer whose ledger this is.
      if (payment.customerId === ledger.customer.id) {
        savedPayment = payment;
        savedFallback = false;
      }
    } catch (error) {
      if (error instanceof UnauthorizedError) {
        redirect("/api/session/expired");
      }
      // The payment may be from another customer or already unreadable. The ledger is
      // still correct, so keep the generic confirmation instead of failing the page.
    }
  }

  return (
    <LedgerScreen
      ledger={ledger}
      savedPayment={savedPayment}
      savedFallback={savedFallback}
    />
  );
}
