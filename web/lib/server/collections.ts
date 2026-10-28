import type {
  CollectionCurrent,
  CollectionSubmission,
} from "@/lib/api/types";
import { authedFetch } from "./backend";

export function getCurrentCollection(
  token: string,
): Promise<CollectionCurrent> {
  return authedFetch<CollectionCurrent>("/api/collections/current", token);
}

export function getCollections(
  token: string,
  filters: { from: string; to: string; userId: string },
): Promise<CollectionSubmission[]> {
  const query = new URLSearchParams();
  if (filters.from) query.set("from", filters.from);
  if (filters.to) query.set("to", filters.to);
  if (filters.userId) query.set("userId", filters.userId);
  const text = query.toString();
  return authedFetch<CollectionSubmission[]>(
    `/api/collections${text ? `?${text}` : ""}`,
    token,
  );
}
