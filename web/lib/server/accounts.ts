import type { ReceivingAccount } from "@/lib/api/types";
import { authedFetch } from "./backend";

export function getAccounts(token: string): Promise<ReceivingAccount[]> {
  return authedFetch<ReceivingAccount[]>("/api/accounts", token);
}
