import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { ALL_ROLES } from "@/lib/roles";
import { getBusinessName } from "@/lib/server/business";
import { requireSession } from "@/lib/server/session";

/**
 * The layout guard keeps every protected route behind a session. Pages call requireSession
 * again because layouts do not re-run on client-side navigation.
 */
export default async function AppLayout({ children }: { children: ReactNode }) {
  const { user } = await requireSession(ALL_ROLES);

  return (
    <AppShell user={user} businessName={getBusinessName()}>
      {children}
    </AppShell>
  );
}
