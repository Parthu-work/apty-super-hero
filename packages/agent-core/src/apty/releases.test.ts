import { describe, expect, it } from "vitest";
import {
  changedIn5x,
  inactiveSegmentsLeaveFile,
  NEW_PANEL_FROM,
  releaseAtLeast,
  savedWeekdayOffset,
  WIDGET_DISPLAY_PER_ENVIRONMENT_FROM,
} from "./releases.js";

describe("releaseAtLeast", () => {
  it("compares major, minor and patch as numbers", () => {
    expect(releaseAtLeast("5.2.4", "5.2.4")).toBe(true);
    expect(releaseAtLeast("5.2.10", "5.2.4")).toBe(true);
    expect(releaseAtLeast("5.10.0", "5.2.4")).toBe(true);
    expect(releaseAtLeast("5.2.3", "5.2.4")).toBe(false);
    expect(releaseAtLeast("4.16.0", "5.2.4")).toBe(false);
    expect(releaseAtLeast("v5.3.0-beta.1", "5.2.4")).toBe(true);
  });

  it("decides nothing for a value that is not a release number", () => {
    expect(releaseAtLeast("latest", "5.2.4")).toBeUndefined();
    expect(releaseAtLeast("5.2", "5.2.4")).toBeUndefined();
  });
});

describe("5.x release splits", () => {
  it.each([
    ["5.2.1", "before", "before"],
    ["5.2.4", "after", "before"],
    ["5.2.5", "after", "after"],
    [undefined, "unknown", "unknown"],
  ])("Client %s", (release, display, panel) => {
    expect(changedIn5x(release, WIDGET_DISPLAY_PER_ENVIRONMENT_FROM)).toBe(
      display,
    );
    expect(changedIn5x(release, NEW_PANEL_FROM)).toBe(panel);
  });

  it("answers for inactive segments only up to the last release read", () => {
    expect(inactiveSegmentsLeaveFile("5.2.1")).toBe(true);
    expect(inactiveSegmentsLeaveFile("5.2.5")).toBe(true);
    expect(inactiveSegmentsLeaveFile("5.2.6")).toBeUndefined();
    expect(inactiveSegmentsLeaveFile(undefined)).toBeUndefined();
  });

  it("reads a weekly schedule's days one off before 5.2.5", () => {
    expect(savedWeekdayOffset("5.2.4")).toBe(0);
    expect(savedWeekdayOffset("5.2.5")).toBe(1);
    expect(savedWeekdayOffset("latest")).toBeUndefined();
  });
});
