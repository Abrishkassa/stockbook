import { redirect } from "next/navigation";
import { UserManager } from "@/components/users/user-manager";
import { ROLES } from "@/lib/roles";
import { ApiRequestError } from "@/lib/server/backend";
import { UnauthorizedError } from "@/lib/server/errors";
import { requireSession } from "@/lib/server/session";
import { getUsers } from "@/lib/server/users";
import type { UserSummary } from "@/lib/api/types";

// One job: owner-only staff administration.
// API calls: /api/auth/me and GET /api/users.
export default async function UsersSettingsPage() {
  const { token, user } = await requireSession([ROLES.owner]);

  let users: UserSummary[];
  try {
    users = await getUsers(token);
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      redirect("/api/session/expired");
    }
    if (error instanceof ApiRequestError && error.status === 403) {
      redirect("/forbidden");
    }
    throw error;
  }

  return <UserManager users={users} currentUserId={user.id} />;
}
