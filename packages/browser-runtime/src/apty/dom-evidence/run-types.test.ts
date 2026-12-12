import { describe, expect, it } from "vitest";
import {
  classifyRun,
  isIndependentRun,
  type NavigationFacts,
  type RunType,
} from "./run-types.js";

const loaded: NavigationFacts = {
  timeOrigin: 1_700_000_000_000.25,
  navigationType: "navigate",
};

describe("classifyRun", () => {
  it("labels a hash-route re-navigation that kept the document a repeat, not fresh", () => {
    const afterHashRoute: NavigationFacts = { ...loaded };

    expect(classifyRun("fresh-document", loaded, afterHashRoute)).toEqual({
      runType: "repeat",
      reason: "same-document",
    });
  });

  it.each([
    "navigate",
    "reload",
  ])("accepts a new time origin reached by %s as a fresh document", (navigationType) => {
    expect(
      classifyRun("fresh-document", loaded, {
        timeOrigin: loaded.timeOrigin + 2500,
        navigationType,
      }),
    ).toEqual({ runType: "fresh-document" });
  });

  it.each([
    "back_forward",
    "prerender",
  ])("does not trust a new document reached by %s", (navigationType) => {
    expect(
      classifyRun("fresh-document", loaded, {
        timeOrigin: loaded.timeOrigin + 2500,
        navigationType,
      }),
    ).toEqual({ runType: "repeat", reason: "navigation-type" });
  });

  it("cannot prove freshness without facts from before the navigation", () => {
    expect(classifyRun("fresh-document", null, loaded)).toEqual({
      runType: "repeat",
      reason: "no-baseline",
    });
  });

  it.each([
    "initial",
    "sibling-record",
    "new-session",
    "next-build",
    "second-locale",
    "repeat",
  ] as RunType[])("passes %s through: its source proves it", (requested) => {
    expect(classifyRun(requested, loaded, loaded)).toEqual({
      runType: requested,
    });
  });
});

describe("isIndependentRun", () => {
  it("counts every run but the baseline and a repeat as persistence evidence", () => {
    const all: RunType[] = [
      "initial",
      "fresh-document",
      "sibling-record",
      "new-session",
      "next-build",
      "second-locale",
      "repeat",
    ];

    expect(all.filter(isIndependentRun)).toEqual([
      "fresh-document",
      "sibling-record",
      "new-session",
      "next-build",
      "second-locale",
    ]);
  });
});
