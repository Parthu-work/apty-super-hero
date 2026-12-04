import { describe, expect, it } from "vitest";
import {
  CASE_SYMPTOMS,
  ENABLED_SYMPTOMS,
  GROUP_ORDER,
  groupsFor,
  groupsForVersion,
} from "./symptoms.js";

describe("the check groups a symptom runs (WP6, C6 order)", () => {
  it("always runs Context and Platform, in the canonical order", () => {
    expect(groupsFor(["S-STEP"])).toEqual([
      "Context",
      "Platform",
      "Steps",
      "Element",
    ]);
  });

  it("runs the union for an ambiguous message, each group once", () => {
    expect(groupsFor(["S-AUTO", "S-LAUNCH"])).toEqual([
      "Context",
      "Platform",
      "Load",
      "Item",
      "Audience",
      "Rules",
      "Auto-trigger",
      "Launch",
      "Steps",
      "User history",
    ]);
  });

  it("names only canonical groups", () => {
    const all = groupsFor([
      "S-WIDGET",
      "S-LIST",
      "S-AUTO",
      "S-LAUNCH",
      "S-STEP",
      "S-DAPTY",
      "S-SCRIPT",
    ]);
    expect(all.every((g) => GROUP_ORDER.includes(g))).toBe(true);
  });

  it("4.x S-AUTO, S-LAUNCH and S-STEP also run the Widget group (AUDIT-CORRECTIONS D6.2)", () => {
    expect(groupsForVersion(["S-STEP"], "4.x")).toEqual([
      "Context",
      "Platform",
      "Widget",
      "Steps",
      "Element",
    ]);
    expect(groupsForVersion(["S-STEP"], "5.x")).toEqual(groupsFor(["S-STEP"]));
    expect(groupsForVersion(["S-LIST"], "4.x")).toEqual(groupsFor(["S-LIST"]));
  });
});

describe("the enabled symptoms (ALL-FEATURES Phase 2 step 4)", () => {
  it("Phase 2 adds tooltips, launchers and validations to Phase 1's five", () => {
    expect([...ENABLED_SYMPTOMS]).toEqual([
      "S-WIDGET",
      "S-LIST",
      "S-AUTO",
      "S-LAUNCH",
      "S-STEP",
      "S-TOOLTIP",
      "S-LAUNCHER",
      "S-VALIDATION",
    ]);
    expect(ENABLED_SYMPTOMS.has("S-ANNOUNCE")).toBe(false);
  });

  it("the case answers every enabled symptom but the widget's, which its own check answers", () => {
    expect([...CASE_SYMPTOMS]).toEqual(
      [...ENABLED_SYMPTOMS].filter((s) => s !== "S-WIDGET"),
    );
  });
});
