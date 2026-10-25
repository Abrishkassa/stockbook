import { PlaceholderPage } from "@/components/placeholder-page";
import { OWNER_SALES_ACCOUNTANT } from "@/lib/roles";
import { requireSession } from "@/lib/server/session";
import { strings } from "@/lib/strings";

// One job: reserve /customers without calling customer APIs yet.
// API calls: /api/auth/me via requireSession only.
export default async function CustomersPage() {
  await requireSession(OWNER_SALES_ACCOUNTANT);

  return (
    <PlaceholderPage
      title={strings.placeholders.customersTitle}
      body={strings.placeholders.customersBody}
    />
  );
}
