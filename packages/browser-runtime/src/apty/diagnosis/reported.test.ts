import { describe, expect, it } from "vitest";
import { lookOf, reportedOf } from "./router.js";

describe("which of a symptom's opposite complaints is made", () => {
  it.each([
    ["S-VALIDATION", "it does not block the save button", "not-blocking"],
    ["S-VALIDATION", "it doesn’t stop users from submitting", "not-blocking"],
    ["S-VALIDATION", "users can still save although it fails", "not-blocking"],
    ["S-VALIDATION", "the button stays enabled", "not-blocking"],
    [
      "S-VALIDATION",
      "users cannot save even when the field is valid",
      undefined,
    ],
    ["S-VALIDATION", "users can’t submit the form", undefined],
    ["S-VALIDATION", "the error message is not showing", undefined],
    ["S-ANNOUNCE", "it comes back every time users log in", "comes-back"],
    ["S-ANNOUNCE", "it keeps showing after I close it", "comes-back"],
    ["S-ANNOUNCE", "it should not show again on every page", "comes-back"],
    ["S-ANNOUNCE", "it is not showing on every page", undefined],
    ["S-KC", "it does not open", "not-opening"],
    ["S-KC", "clicking it does nothing", "not-opening"],
    ["S-KC", "it is missing from the widget", undefined],
    ["S-LIST", "it does not open", undefined],
    ["S-STEP", "step 2 is in the middle of the screen", "misplaced"],
    ["S-STEP", "the balloon opens in the wrong place", "misplaced"],
    ["S-STEP", "step 2 is on the wrong element", undefined],
    ["S-STEP", "the highlight stays on top of our dialog", "highlight-stays"],
    ["S-STEP", "the workflow skips step 3", "skips"],
    ["S-STEP", "clicking the launcher again closes the step", "relaunched"],
    ["S-TOOLTIP", "it is in the middle of the screen", undefined],
    ["S-TOOLTIP", "the balloon is far from its icon", "away"],
    ["S-TOOLTIP", "it opens in the wrong place", "away"],
    ["S-VALIDATION", "the message is not next to the field", "away"],
  ] as const)("%s, '%s': %s", (symptom, message, reported) => {
    expect(reportedOf(message, [symptom])).toBe(reported);
  });
});

describe("what a message about how Apty looks complains of", () => {
  it.each([
    ["our page looks broken since Apty was added", undefined, "page"],
    ["the Apty css changes the buttons of our page", undefined, "page"],
    ["the tooltip looks broken since we updated Apty", "tooltip", undefined],
    ["the custom CSS is not applied to the workflow", "workflow", "css"],
    ["the css of our site changes the tooltips", "tooltip", "page-css"],
    ["the widget has the wrong font", "widget", "font"],
    ["the launcher icon is blank", "launcher", "icon"],
    ["the button colour is wrong", undefined, "button"],
    ["the text colour is hard to read", undefined, "text"],
    ["our brand colours are gone", undefined, "colour"],
  ] as const)("%s", (message, kind, about) => {
    expect(lookOf(message)).toEqual({
      message,
      ...(kind ? { kind } : {}),
      ...(about ? { about } : {}),
    });
  });

  it("tells a theme that was changed from one that is only wrong", () => {
    expect(lookOf("I changed the theme but nothing moved").changed).toBe(true);
    expect(lookOf("the theme is wrong").changed).toBeUndefined();
  });
});
