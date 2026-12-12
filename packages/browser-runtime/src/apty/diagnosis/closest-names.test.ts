import { describe, expect, it } from "vitest";
import { closestNames } from "./closest-names";

const NAMES = ["Create a lead", "Request a quote", "Export a report"];

describe("closestNames", () => {
  it("finds a name with its words in another order", () => {
    expect(closestNames("lead create", NAMES)).toEqual(["Create a lead"]);
  });

  it("finds a misspelled name", () => {
    expect(closestNames("Exprot a reprot", NAMES)).toEqual(["Export a report"]);
  });

  it("names nothing when no published name is close", () => {
    expect(closestNames("Approve the timesheet", NAMES)).toEqual([]);
  });
});
