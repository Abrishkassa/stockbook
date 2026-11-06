import Link from "next/link";
import {
  StatusScreen,
  statusPrimaryActionClass,
} from "@/components/system/status-screen";
import { ALL_ROLES } from "@/lib/roles";
import { requireSession } from "@/lib/server/session";
import { strings } from "@/lib/strings";

// One job: explain a role mismatch without leaking another role's screen.
// API calls: /api/auth/me via requireSession only.
export default async function ForbiddenPage() {
  await requireSession(ALL_ROLES);

  return (
    <StatusScreen
      pill={strings.forbidden.noAccess}
      title={strings.forbidden.title}
      body={strings.forbidden.body}
      helpLabel={strings.forbidden.helpLabel}
      actions={
        <Link href="/" className={statusPrimaryActionClass}>
          {strings.forbidden.backHome}
        </Link>
      }
    />
  );
}
