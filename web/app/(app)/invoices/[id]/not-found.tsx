import Link from "next/link";
import {
  StatusScreen,
  statusPrimaryActionClass,
} from "@/components/system/status-screen";
import { strings } from "@/lib/strings";

export default function InvoiceNotFound() {
  return (
    <StatusScreen
      pill={strings.invoice.notFoundTitle}
      title={strings.invoice.notFoundTitle}
      body={strings.invoice.notFoundBody}
      helpLabel={strings.notFound.helpLabel}
      actions={
        <Link href="/" className={statusPrimaryActionClass}>
          {strings.invoice.backHome}
        </Link>
      }
    />
  );
}
