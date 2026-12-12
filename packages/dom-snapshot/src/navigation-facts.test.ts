import { describe, expect, it } from "vitest";
import { readNavigationFacts } from "./navigation-facts.js";

function fakeWindow(performance: Partial<Performance>) {
  return { performance: performance as Performance };
}

describe("readNavigationFacts", () => {
  it("reads the document's time origin and navigation type", () => {
    const win = fakeWindow({
      timeOrigin: 1700000000123.5,
      getEntriesByType: () =>
        [{ type: "reload" }] as unknown as PerformanceEntryList,
    });

    expect(readNavigationFacts(win)).toEqual({
      timeOrigin: 1700000000123.5,
      navigationType: "reload",
    });
  });

  it("falls back to a plain navigation when there is no navigation entry", () => {
    const empty = fakeWindow({ timeOrigin: 5, getEntriesByType: () => [] });
    const throwing = fakeWindow({
      timeOrigin: 6,
      getEntriesByType: () => {
        throw new TypeError("unsupported");
      },
    });

    expect(readNavigationFacts(empty).navigationType).toBe("navigate");
    expect(readNavigationFacts(throwing)).toEqual({
      timeOrigin: 6,
      navigationType: "navigate",
    });
  });
});
