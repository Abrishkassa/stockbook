import { PlaceholderPage } from "@/components/placeholder-page";
import { OWNER_SALES } from "@/lib/roles";
import { requireSession } from "@/lib/server/session";
import { strings } from "@/lib/strings";

// One job: reserve /sale without calling sale or stock APIs yet.
// API calls: /api/auth/me via requireSession only.
export default async function SalePage() {
  await requireSession(OWNER_SALES);

  return (
    <PlaceholderPage
      title={strings.placeholders.saleTitle}
      body={strings.placeholders.saleBody}
    />
  );
}
