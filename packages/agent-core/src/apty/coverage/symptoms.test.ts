import { describe, expect, it } from "vitest";
import { GROUP_ORDER, groupsFor, groupsForVersion } from "./symptoms.js";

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
