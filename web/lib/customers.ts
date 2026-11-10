import { strings } from "./strings";

export type CustomerFormValues = {
  name: string;
  phone: string;
  creditLimit: string;
};

export type CustomerFormIssue = {
  path: keyof CustomerFormValues;
  message: string;
};

export type CustomerSubmission = {
  name: string;
  phone: string | null;
  creditLimit: number | null;
};

export type CustomerFormResult =
  | { ok: true; data: CustomerSubmission }
  | { ok: false; issues: CustomerFormIssue[] };

const CREDIT_LIMIT = /^\d+(\.\d{1,2})?$/;

/** Keeps the value inside PostgreSQL numeric(18,2) and JavaScript's exact range. */
export const MAX_CREDIT_LIMIT = 999_999_999_999_999;

export function emptyCustomerForm(): CustomerFormValues {
  return {
    name: "",
    phone: "",
    creditLimit: "",
  };
}

export function validateCustomerValues(
  values: CustomerFormValues,
  canSetCreditLimit: boolean,
): CustomerFormResult {
  const issues: CustomerFormIssue[] = [];
  const validation = strings.customers.newCustomer.validation;

  const name = values.name.trim();
  if (!name) {
    issues.push({ path: "name", message: validation.name });
  } else if (name.length > 200) {
    issues.push({ path: "name", message: validation.nameLength });
  }

  const phone = values.phone.trim();
  if (phone.length > 50) {
    issues.push({ path: "phone", message: validation.phoneLength });
  }

  const creditLimitText = values.creditLimit.trim();
  let creditLimit: number | null = null;
  if (creditLimitText) {
    const parsed = Number(creditLimitText);
    if (!canSetCreditLimit) {
      issues.push({
        path: "creditLimit",
        message: validation.creditLimitOwner,
      });
    } else if (
      !CREDIT_LIMIT.test(creditLimitText) ||
      !Number.isFinite(parsed) ||
      parsed > MAX_CREDIT_LIMIT
    ) {
      issues.push({
        path: "creditLimit",
        message: validation.creditLimit,
      });
    } else {
      creditLimit = parsed;
    }
  }

  if (issues.length > 0) return { ok: false, issues };

  return {
    ok: true,
    data: {
      name,
      phone: phone || null,
      creditLimit,
    },
  };
}
