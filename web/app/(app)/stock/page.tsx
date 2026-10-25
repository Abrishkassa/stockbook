import { PlaceholderPage } from "@/components/placeholder-page";
import { OWNER_SALES_WAREHOUSE } from "@/lib/roles";
import { requireSession } from "@/lib/server/session";
import { strings } from "@/lib/strings";

// One job: reserve /stock without calling item or stock APIs yet.
// API calls: /api/auth/me via requireSession only.
export default async function StockPage() {
  await requireSession(OWNER_SALES_WAREHOUSE);

  return (
    <PlaceholderPage
      title={strings.placeholders.stockTitle}
      body={strings.placeholders.stockBody}
    />
  );
}
