import { redirect } from "next/navigation";
import { CollectionsScreen } from "@/components/collections/collections-screen";
import type {
  CollectionCurrent,
  CollectionSubmission,
} from "@/lib/api/types";
import {
  collectionRangeError,
  readCollectionFilters,
} from "@/lib/collections";
import type { RawSearchParams } from "@/lib/history";
import { OWNER_SALES_ACCOUNTANT, ROLES } from "@/lib/roles";
import { ApiRequestError } from "@/lib/server/backend";
import {
  getCollections,
  getCurrentCollection,
} from "@/lib/server/collections";
import { UnauthorizedError } from "@/lib/server/errors";
import { requireSession } from "@/lib/server/session";

type CollectionsPageProps = {
  searchParams: Promise<RawSearchParams>;
};

// One job: hand over today's money and review who submitted what.
// API calls: /api/auth/me, GET /api/collections/current and GET /api/collections.
export default async function CollectionsPage({
  searchParams,
}: CollectionsPageProps) {
  const { token, user } = await requireSession(OWNER_SALES_ACCOUNTANT);
  const filters = readCollectionFilters(await searchParams);
  const rangeError = collectionRangeError(filters);

  let current: CollectionCurrent;
  let submissions: CollectionSubmission[];
  try {
    current = await getCurrentCollection(token);
    submissions = rangeError
      ? []
      : await getCollections(token, { ...filters, userId: "" });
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
    <CollectionsScreen
      current={current}
      submissions={submissions}
      filters={filters}
      rangeError={rangeError}
      canConfirm={
        user.role === ROLES.owner || user.role === ROLES.accountant
      }
    />
  );
}
