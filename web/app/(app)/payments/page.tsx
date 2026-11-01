import { redirect } from "next/navigation";
import { PaymentHistory } from "@/components/payments/payment-history";
import type { CustomerSummary, PaymentListItem } from "@/lib/api/types";
import {
  historyRangeError,
  readHistoryFilters,
  type RawSearchParams,
} from "@/lib/history";
import { OWNER_ACCOUNTANT } from "@/lib/roles";
import { ApiRequestError } from "@/lib/server/backend";
import { getCustomers } from "@/lib/server/customers";
import { UnauthorizedError } from "@/lib/server/errors";
import { getPayments } from "@/lib/server/payments";
import { requireSession } from "@/lib/server/session";
import { fmt } from "@/lib/i18n";
import { getRequestI18n } from "@/lib/i18n/server";

type PaymentsPageProps = {
  searchParams: Promise<RawSearchParams>;
};

// One job: show money received, with voids kept in the list for audit.
// API calls: /api/auth/me, GET /api/customers and GET /api/payments.
export default async function PaymentsPage({
  searchParams,
}: PaymentsPageProps) {
  const { strings, locale } = await getRequestI18n();
  const { token } = await requireSession(OWNER_ACCOUNTANT);
  const filters = readHistoryFilters(await searchParams);
  const rangeError = historyRangeError(filters);

  let payments: PaymentListItem[] = [];
  let customers: CustomerSummary[];

  try {
    [payments, customers] = await Promise.all([
      rangeError ? Promise.resolve([]) : getPayments(token, filters),
      getCustomers(token),
    ]);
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
    <PaymentHistory
      payments={payments}
      customers={customers}
      filters={filters}
      rangeError={rangeError ? strings.payments.fromAfterTo : null}
    />
  );
}
