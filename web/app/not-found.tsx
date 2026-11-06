import Link from "next/link";
import {
  StatusScreen,
  statusPrimaryActionClass,
} from "@/components/system/status-screen";
import { strings } from "@/lib/strings";

// One job: send a mistyped address back to a screen that exists.
export default function NotFound() {
  return (
    <StatusScreen
      standalone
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
