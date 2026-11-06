import Link from "next/link";
import {
  StatusScreen,
  statusPrimaryActionClass,
} from "@/components/system/status-screen";
import { strings } from "@/lib/strings";

// Keeps the sidebar and phone bar while explaining a missing record.
export default function AppNotFound() {
  return (
    <StatusScreen
      pill={strings.notFound.pill}
      title={strings.notFound.title}
      body={strings.notFound.body}
      helpLabel={strings.notFound.helpLabel}
      helpText={strings.notFound.helpText}
      actions={
        <Link href="/" className={statusPrimaryActionClass}>
          {strings.notFound.backHome}
        </Link>
      }
    />
  );
}
