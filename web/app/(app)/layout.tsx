import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { I18nProvider } from "@/lib/i18n/client";
import { getRequestI18n } from "@/lib/i18n/server";
import { ALL_ROLES } from "@/lib/roles";
import { requireSession } from "@/lib/server/session";

/**
 * The layout guard keeps every protected route behind a session. Pages call requireSession
 * again because layouts do not re-run on client-side navigation.
 */
export default async function AppLayout({ children }: { children: ReactNode }) {
  const { locale, strings } = await getRequestI18n();
  const { user } = await requireSession(ALL_ROLES);

  return (
    <I18nProvider locale={locale} strings={strings}>
      <AppShell user={user}>{children}</AppShell>
    </I18nProvider>
  );
}
