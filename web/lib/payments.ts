import type {
  CustomerSummary,
  PaymentMethod,
  ReceivingAccount,
} from "@/lib/api/types";
import {
  activeAccountsForMethod,
  cleanReference,
  validateReceiptChoice,
} from "./payment-methods";
import { getStrings } from "./i18n";
import type { Strings } from "./i18n/types";

export type PaymentFormValues = {
  customerId: string;
  amount: string;
  method: PaymentMethod;
  receivingAccountId: string;
  reference: string;
};

export type PaymentValidationIssue = {
  path: keyof PaymentFormValues | "form";
  message: string;
};

export type PaymentSubmission = {
  customerId: string;
  amount: number;
  method: PaymentMethod;
  receivingAccountId: string | null;
  reference: string | null;
};

export type PaymentValidationResult =
  | { ok: true; data: PaymentSubmission }
  | { ok: false; issues: PaymentValidationIssue[] };

export function emptyPaymentForm(): PaymentFormValues {
  return {
    customerId: "",
    amount: "",
    method: "Cash",
    receivingAccountId: "",
    reference: "",
  };
}

const AMOUNT = /^\d+(\.\d{1,2})?$/;

export function validatePaymentValues(
  values: PaymentFormValues,
  customers: CustomerSummary[],
  accounts: ReceivingAccount[],
  strings: Strings = getStrings("en"),
): PaymentValidationResult {
  const issues: PaymentValidationIssue[] = [];

  if (!customers.some((customer) => customer.id === values.customerId)) {
    issues.push({
      path: "customerId",
      message: strings.payments.newPayment.validation.customer,
    });
  }

  const amount = values.amount.trim();
  if (!AMOUNT.test(amount) || Number(amount) < 0.01) {
    issues.push({
      path: "amount",
      message: strings.payments.newPayment.validation.amount,
    });
  }

  if (activeAccountsForMethod(accounts, values.method).length === 0 &&
    values.method !== "Cash" &&
    values.method !== "Cheque") {
    issues.push({
      path: "receivingAccountId",
      message: strings.payments.newPayment.validation.account,
    });
  }

  for (const issue of validateReceiptChoice(
    values.method,
    values.receivingAccountId,
    values.reference,
    accounts,
    {
      method: strings.payments.newPayment.validation.method,
      account: strings.payments.newPayment.validation.account,
      reference: strings.payments.newPayment.validation.reference,
      referenceLength:
        strings.payments.newPayment.validation.referenceLength,
    },
  )) {
    const path =
      issue.field === "reference"
        ? "reference"
        : issue.field === "receivingAccountId"
          ? "receivingAccountId"
          : "method";
    if (!issues.some((existing) => existing.path === path)) {
      issues.push({ path, message: issue.message });
    }
  }

  if (issues.length > 0) return { ok: false, issues };

  const needsAccount =
    values.method === "BankTransfer" || values.method === "MobileMoney";

  return {
    ok: true,
    data: {
      customerId: values.customerId,
      amount: Number(amount),
      method: values.method,
      receivingAccountId: needsAccount
        ? values.receivingAccountId.trim() || null
        : null,
      reference: cleanReference(values.reference),
    },
  };
}
