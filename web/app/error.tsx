"use client";

import {
  StatusScreen,
  statusPrimaryActionClass,
} from "@/components/system/status-screen";
import { strings } from "@/lib/strings";

type ErrorProps = {
  retry: () => void;
};

// One job: recover a failed screen without losing the rest of the app.
export default function Error({ retry }: ErrorProps) {
  return (
    <StatusScreen
      alert
      pill={strings.errors.pill}
      title={strings.errors.title}
      body={strings.errors.retryHint}
      helpLabel={strings.errors.helpLabel}
      helpText={strings.errors.helpText}
      actions={
        <button
          type="button"
          onClick={() => retry()}
          className={statusPrimaryActionClass}
        >
          {strings.errors.retry}
        </button>
      }
    />
  );
}
