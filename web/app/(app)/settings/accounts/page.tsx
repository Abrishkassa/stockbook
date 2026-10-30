import { redirect } from "next/navigation";
import { AccountSettings } from "@/components/settings/account-settings";
import type { ReceivingAccount } from "@/lib/api/types";
import { ROLES } from "@/lib/roles";
import { getAccounts } from "@/lib/server/accounts";
import { ApiRequestError } from "@/lib/server/backend";
import { UnauthorizedError } from "@/lib/server/errors";
import { requireSession } from "@/lib/server/session";

// One job: owner-only receiving-account settings.
// API calls: /api/auth/me and GET /api/accounts.
export default async function AccountsSettingsPage() {
  const { token } = await requireSession([ROLES.owner]);

  let accounts: ReceivingAccount[];
  try {
    accounts = await getAccounts(token);
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      redirect("/api/session/expired");
    }
    if (error instanceof ApiRequestError && error.status === 403) {
      redirect("/forbidden");
    }
    throw error;
  }

  return <AccountSettings accounts={accounts} />;
}
