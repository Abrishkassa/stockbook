import { redirect } from "next/navigation";
import { OWNER_ACCOUNTANT } from "@/lib/roles";
import { requireSession } from "@/lib/server/session";

// One job: give Owner and Accountant a stable Today URL while / routes each role.
// API calls: /api/auth/me via requireSession only.
export default async function TodayPage() {
  await requireSession(OWNER_ACCOUNTANT);
  redirect("/");
}
