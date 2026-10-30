import { describe, expect, it } from "vitest";
import type { CollectionSubmission } from "../lib/api/types";
import {
  buildCollectionPath,
  collectionRangeError,
  differenceText,
  differenceTone,
  filterSubmissionsByPerson,
  peopleFromSubmissions,
  readCollectionFilters,
} from "../lib/collections";
import { formatEtb } from "../lib/money";
import { strings } from "../lib/strings";

function submission(
  overrides: Partial<CollectionSubmission> = {},
): CollectionSubmission {
  return {
    id: "submission-1",
    userId: "user-1",
    userName: "Sara Sales",
    submittedAt: "2026-10-27T10:00:00Z",
    expectedCash: 1000,
    declaredCash: 1000,
    difference: 0,
    note: null,
    status: "Submitted",
    confirmedByUserId: null,
    confirmedByName: null,
    confirmedAt: null,
    voidedAfterSubmission: 0,
    changedAfterSubmission: false,
    lines: [],
    ...overrides,
  };
}

describe("collection filters", () => {
  it("reads only simple query values", () => {
    expect(
      readCollectionFilters({
        from: "2026-10-01",
        to: ["2026-10-02", "2026-10-03"],
        userId: ["user-1"],
      }),
    ).toEqual({ from: "2026-10-01", to: "", userId: "" });
    expect(readCollectionFilters({})).toEqual({
      from: "",
      to: "",
      userId: "",
    });
  });

  it("rejects impossible days and reversed ranges", () => {
    expect(
      collectionRangeError({ from: "2026-02-30", to: "", userId: "" }),
    ).toBe(strings.collections.fromAfterTo);
    expect(
      collectionRangeError({
        from: "2026-10-27",
        to: "2026-10-26",
        userId: "",
      }),
    ).toBe(strings.collections.fromAfterTo);
    expect(
      collectionRangeError({
        from: "2026-10-26",
        to: "2026-10-27",
        userId: "",
      }),
    ).toBeNull();
  });

  it("builds a shareable history path without empty parameters", () => {
    expect(
      buildCollectionPath({
        from: "2026-10-01",
        to: "",
        userId: "user 1",
      }),
    ).toBe("/collections?from=2026-10-01&userId=user+1");
    expect(
      buildCollectionPath({ from: "", to: "", userId: "" }),
    ).toBe("/collections");
  });
});

describe("collection differences", () => {
  it("explains overages, shortages and exact counts", () => {
    expect(differenceText(25)).toBe(
      strings.collections.differencePositive(formatEtb(25)),
    );
    expect(differenceText(-25)).toBe(
      strings.collections.differenceNegative(formatEtb(25)),
    );
    expect(differenceText(0)).toBe(strings.collections.differenceEven);
    expect(differenceTone(25)).toBe("warning");
    expect(differenceTone(-25)).toBe("danger");
    expect(differenceTone(0)).toBe("success");
  });
});

describe("collection people and history", () => {
  const submissions = [
    submission({ id: "a", userId: "user-2", userName: "Zed" }),
    submission({ id: "b", userId: "user-1", userName: "Sara" }),
    submission({ id: "c", userId: "user-2", userName: "Zed" }),
    submission({ id: "d", userId: "user-3", userName: null }),
  ];

  it("deduplicates people and sorts them by display name", () => {
    expect(peopleFromSubmissions(submissions)).toEqual([
      { userId: "user-1", userName: "Sara" },
      { userId: "user-3", userName: strings.collections.noCustomer },
      { userId: "user-2", userName: "Zed" },
    ]);
  });

  it("filters by person while keeping the all-people view", () => {
    expect(filterSubmissionsByPerson(submissions, "")).toBe(submissions);
    expect(
      filterSubmissionsByPerson(submissions, "user-2").map((item) => item.id),
    ).toEqual(["a", "c"]);
    expect(filterSubmissionsByPerson(submissions, "missing")).toEqual([]);
  });
});
