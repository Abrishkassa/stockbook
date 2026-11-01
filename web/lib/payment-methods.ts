import type {
  InvoicePaymentMethod,
  PaymentMethod,
  ReceivingAccount,
  ReceivingAccountType,
} from "@/lib/api/types";
import { getStrings } from "@/lib/i18n";
import type { Strings } from "@/lib/i18n/types";

export const PAYMENT_METHODS: readonly PaymentMethod[] = [
  "Cash",
  "BankTransfer",
  "MobileMoney",
  "Cheque",
];

export const INVOICE_PAYMENT_METHODS: readonly InvoicePaymentMethod[] = [
  "Cash",
  "BankTransfer",
  "MobileMoney",
];

export function isPaymentMethod(value: unknown): value is PaymentMethod {
  return (
    typeof value === "string" &&
    PAYMENT_METHODS.includes(value as PaymentMethod)
  );
}

export function isInvoicePaymentMethod(
  value: unknown,
): value is InvoicePaymentMethod {
  return (
    typeof value === "string" &&
    INVOICE_PAYMENT_METHODS.includes(value as InvoicePaymentMethod)
  );
}

export function paymentMethodLabel(
  method: PaymentMethod | string | null | undefined,
  strings: Strings = getStrings("en"),
): string {
  if (isPaymentMethod(method)) return strings.payments.methods[method];
  return method || strings.payments.noReference;
}

export function accountTypeForMethod(
  method: PaymentMethod,
): ReceivingAccountType | null {
  if (method === "BankTransfer") return "Bank";
  if (method === "MobileMoney") return "MobileMoney";
  return null;
}

export function activeAccountsForMethod(
  accounts: readonly ReceivingAccount[],
  method: PaymentMethod,
): ReceivingAccount[] {
  const type = accountTypeForMethod(method);
  if (!type) return [];
  return accounts.filter(
    (account) => account.isActive && account.type === type,
  );
}

export function receivingAccountLabel(account: ReceivingAccount): string {
  return [account.name, account.accountNumber].filter(Boolean).join(" · ");
}

export type ReceiptChoiceIssue = {
  field: "paymentMethod" | "receivingAccountId" | "paymentReference" | "method" | "reference";
  message: string;
};

type ReceiptChoiceMessages = {
  method: string;
  account: string;
  reference: string;
  referenceLength: string;
};

/**
 * The browser mirror of ReceivingAccountRules. The backend is still the security boundary:
 * this exists so staff see a clear, immediate message and never lose typed data.
 */
export function validateReceiptChoice(
  method: PaymentMethod,
  receivingAccountId: string,
  reference: string,
  accounts: readonly ReceivingAccount[],
  messages: ReceiptChoiceMessages,
): ReceiptChoiceIssue[] {
  const issues: ReceiptChoiceIssue[] = [];
  const accountType = accountTypeForMethod(method);

  if (accountType === null) {
    if (reference.trim().length > 100) {
      issues.push({
        field: "reference",
        message: messages.referenceLength,
      });
    }
    return issues;
  }

  const account = accounts.find(
    (candidate) => candidate.id === receivingAccountId,
  );
  if (!account || !account.isActive || account.type !== accountType) {
    issues.push({ field: "receivingAccountId", message: messages.account });
  }

  const trimmed = reference.trim();
  if (!trimmed) {
    issues.push({ field: "reference", message: messages.reference });
  } else if (trimmed.length > 100) {
    issues.push({ field: "reference", message: messages.referenceLength });
  }

  return issues;
}

export function cleanReference(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}
