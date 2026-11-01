import { redirect } from "next/navigation";
import { InvoiceHistory } from "@/components/invoices/invoice-history";
import type { CustomerSummary, InvoiceListItem } from "@/lib/api/types";
import {
  historyRangeError,
  readHistoryFilters,
  type RawSearchParams,
} from "@/lib/history";
import { OWNER_SALES_ACCOUNTANT } from "@/lib/roles";
import { ApiRequestError } from "@/lib/server/backend";
import { getCustomers } from "@/lib/server/customers";
import { UnauthorizedError } from "@/lib/server/errors";
import { getInvoiceHistory } from "@/lib/server/invoices";
import { requireSession } from "@/lib/server/session";
import { fmt } from "@/lib/i18n";
import { getRequestI18n } from "@/lib/i18n/server";

type InvoicesPageProps = {
  searchParams: Promise<RawSearchParams>;
};

// One job: show sales history with Addis-day, customer and number filters.
// API calls: /api/auth/me, GET /api/customers and GET /api/invoices.
export default async function InvoicesPage({
  searchParams,
}: InvoicesPageProps) {
  const { strings, locale } = await getRequestI18n();
  const { token } = await requireSession(OWNER_SALES_ACCOUNTANT);
  const filters = readHistoryFilters(await searchParams);
  const rangeError = historyRangeError(filters);

  let invoices: InvoiceListItem[] = [];
  let customers: CustomerSummary[];

  try {
    [invoices, customers] = await Promise.all([
      rangeError ? Promise.resolve([]) : getInvoiceHistory(token, filters),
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
    <InvoiceHistory
      invoices={invoices}
      customers={customers}
      filters={filters}
      rangeError={
        rangeError ? strings.invoices.fromAfterTo : null
      }
    />
  );
}
