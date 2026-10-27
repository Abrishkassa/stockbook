import { notFound, redirect } from "next/navigation";
import { CustomerLedgerView } from "@/components/customers/customer-ledger";
import type { CustomerLedger } from "@/lib/api/types";
import { OWNER_ACCOUNTANT } from "@/lib/roles";
import { ApiRequestError } from "@/lib/server/backend";
import { getCustomerLedger } from "@/lib/server/customers";
import { UnauthorizedError } from "@/lib/server/errors";
import { requireSession } from "@/lib/server/session";

type CustomerLedgerPageProps = {
  params: Promise<{ id: string }>;
};

// One job: show one customer's statement, including voided entries for audit.
// API calls: /api/auth/me and GET /api/customers/{id}/ledger.
export default async function CustomerLedgerPage({
  params,
}: CustomerLedgerPageProps) {
  const { token } = await requireSession(OWNER_ACCOUNTANT);
  const { id } = await params;

  let ledger: CustomerLedger;
  try {
    ledger = await getCustomerLedger(token, id);
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      redirect("/api/session/expired");
    }
    if (error instanceof ApiRequestError && error.status === 403) {
      redirect("/forbidden");
    }
    if (error instanceof ApiRequestError && error.status === 404) {
      notFound();
    }
    throw error;
  }

  return <CustomerLedgerView ledger={ledger} />;
}
