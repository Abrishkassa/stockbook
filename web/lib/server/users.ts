import type { UserSummary } from "@/lib/api/types";
import { authedFetch } from "./backend";

export function getUsers(token: string): Promise<UserSummary[]> {
  return authedFetch<UserSummary[]>("/api/users", token);
}
