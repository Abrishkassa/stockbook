import { describe, expect, it } from "vitest";
import {
  emptyCustomerForm,
  validateCustomerValues,
} from "../lib/customers";

describe("new customer validation", () => {
  it("trims the name and phone and clears blank optional fields", () => {
    const parsed = validateCustomerValues(
      {
        name: "  Abebe Trading  ",
        phone: "  0911000000  ",
        creditLimit: "  ",
      },
      true,
    );

    expect(parsed).toEqual({
      ok: true,
      data: {
        name: "Abebe Trading",
        phone: "0911000000",
        creditLimit: null,
      },
    });
  });

  it("accepts zero and two-decimal credit limits", () => {
    const zero = validateCustomerValues(
      { ...emptyCustomerForm(), name: "Zero limit", creditLimit: "0" },
      true,
    );
    expect(zero.ok && zero.data.creditLimit).toBe(0);

    const fractional = validateCustomerValues(
      { ...emptyCustomerForm(), name: "Fraction", creditLimit: "1500.50" },
      true,
    );
    expect(fractional.ok && fractional.data.creditLimit).toBe(1500.5);
  });

  it("requires a name of at most 200 characters", () => {
    const blank = validateCustomerValues(
      { ...emptyCustomerForm(), name: "   " },
      true,
    );
    expect(blank.ok).toBe(false);
    if (!blank.ok) {
      expect(blank.issues).toContainEqual({
        path: "name",
        message: "Enter the customer's name.",
      });
    }

    const long = validateCustomerValues(
      { ...emptyCustomerForm(), name: "a".repeat(201) },
      true,
    );
    expect(long.ok).toBe(false);
    if (!long.ok) {
      expect(long.issues).toContainEqual({
        path: "name",
        message: "Customer name cannot be longer than 200 characters.",
      });
    }
  });

  it("rejects negative or over-precise credit limits", () => {
    for (const creditLimit of ["-1", "1.234", "abc", "1,000", "1000000000000000"]) {
      const parsed = validateCustomerValues(
        { ...emptyCustomerForm(), name: "Limit", creditLimit },
        true,
      );
      expect(parsed.ok).toBe(false);
      if (!parsed.ok) {
        expect(parsed.issues).toContainEqual({
          path: "creditLimit",
          message:
            "Enter a credit limit of 0 or more, with up to 2 decimals.",
        });
      }
    }
  });

  it("does not let Sales set a credit limit", () => {
    const parsed = validateCustomerValues(
      { ...emptyCustomerForm(), name: "Sales customer", creditLimit: "500" },
      false,
    );

    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.issues).toContainEqual({
        path: "creditLimit",
        message: "Only an Owner can set a credit limit.",
      });
    }
  });

  it("limits the phone to 50 characters", () => {
    const parsed = validateCustomerValues(
      { ...emptyCustomerForm(), name: "Phone", phone: "0".repeat(51) },
      true,
    );

    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.issues).toContainEqual({
        path: "phone",
        message: "Phone cannot be longer than 50 characters.",
      });
    }
  });
});
