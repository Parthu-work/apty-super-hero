import { describe, expect, it } from "vitest";
import { routeSpec } from "./route-ids.js";
import { autoStartSaid, checksFor, excessOf } from "./router.js";
import { widelyRead } from "./wide-wording.js";

/** What a message starts with no AI key: the exact patterns' check, else the wide reading's. */
const reading = (message: string) => {
  const [exact] = checksFor(message);
  if (exact) {
    const { route, symptom } = exact;
    return {
      pack: route.packId,
      symptom,
      ...("excess" in route ? { excess: route.excess } : {}),
    };
  }
  const wide = widelyRead(message.toLowerCase());
  return wide && { ...routeSpec(wide.routeId), kind: wide.kind };
};

describe("wordings that once started no check", () => {
  it.each([
    "everything shows twice",
    "all tooltips show twice",
    "the Apty content shows twice",
    "there are two widgets",
    "the 4.x and 5.x widgets both show",
  ])("two players: %s", (message) => {
    expect(reading(message)?.pack).toBe("widget-not-visible");
  });

  it.each([
    "the tooltip shows on every page",
    "the announcement appears on too many pages",
    "people outside the group see our announcement",
    "the launcher shows on pages where it should not",
    "the tooltip is visible to everyone",
  ])("shown too widely: %s", (message) => {
    expect(reading(message)?.excess).toBe("shown");
  });

  it.each([
    "the steps are all centred",
    "every balloon is in the middle of the screen",
    "the balloon is in the wrong place",
    "step 1 is in the wrong position",
    "the balloon floats in the middle",
  ])("a balloon off its element: %s", (message) => {
    expect(reading(message)?.pack).toBe("element-not-found");
  });

  it.each([
    "our theme colours are gone",
    "the tooltip has the wrong colours",
  ])("the look: %s", (message) => {
    expect(reading(message)?.symptom).toBe("S-LOOK");
  });

  it("does not take an announcement that comes back for one shown too widely", () => {
    const read = reading("the announcement keeps coming back");
    expect(read?.pack).toBe("content-not-visible");
    expect(read?.excess).toBeUndefined();
  });
});

describe("other words for a kind", () => {
  it.each([
    ["launcher", "the button we placed on the page starts the wrong guide"],
    ["launcher", "the pulsing dot is gone"],
    ["tooltip", "the little i icons next to the fields are gone"],
    ["announcement", "the message box at login comes back each morning"],
    ["knowledge", "the pdf link in the help panel is gone"],
    [
      "validation",
      "the red text under the postcode field stays although it is right",
    ],
  ])("%s: %s", (kind, message) => {
    expect(widelyRead(message)?.kind).toMatch(new RegExp(`^${kind}`));
  });
});

describe("a message that says only that something is wrong", () => {
  it.each([
    "issue with apty pls check",
    "hi team, there is a problem with our apty",
    "please help",
  ])("starts no check, so the Agent asks: %s", (message) => {
    expect(reading(message)).toBeUndefined();
  });

  it("is not one that also says what", () => {
    expect(reading("problem with apty: the widget is not there")?.pack).toBe(
      "widget-not-visible",
    );
  });
});

describe("widelyRead", () => {
  it("reads the subject and how it fails, in either order", () => {
    expect(widelyRead("our hint never turns up")).toMatchObject({
      kind: "tooltip",
    });
  });

  it("names no kind for a content problem it cannot place, so the picker asks", () => {
    expect(widelyRead("it is not there")).toBeUndefined();
  });

  it.each([
    "good morning",
    "how do i create a tooltip",
  ])("leaves what reports no failure: %s", (message) => {
    expect(widelyRead(message)).toBeUndefined();
  });
});

describe("excessOf", () => {
  it.each([
    ["it shows on every page", "shown", [], "pages"],
    ["everyone sees it on every page", "shown", [], "people"],
    ["it expired last month and still shows", "shown", [], "ended"],
    ["starts by itself at every login", undefined, ["S-AUTO"], "often"],
    ["the script runs many times", undefined, ["S-SCRIPT"], "script"],
    ["does not start by itself", undefined, ["S-AUTO"], undefined],
    ["the script does not run", undefined, ["S-SCRIPT"], undefined],
  ] as const)("%s", (message, asked, symptoms, excess) => {
    expect(excessOf(message, asked, symptoms)).toBe(excess);
  });
});

describe("autoStartSaid", () => {
  const ALL = ["S-LIST", "S-LAUNCH", "S-AUTO"] as const;

  it.each([
    ["the workflow does not start automatically", undefined],
    ["the workflow does not start", "maybe"],
    ["the balloon covers the form", "no"],
    ["the workflow starts by itself at every login", "no"],
  ])("%s: %s", (message, said) => {
    expect(autoStartSaid(message, ALL)).toBe(said);
  });

  it("has nothing to weigh when the auto-start is all that is checked", () => {
    expect(autoStartSaid("it does not work", ["S-AUTO"])).toBeUndefined();
  });
});
