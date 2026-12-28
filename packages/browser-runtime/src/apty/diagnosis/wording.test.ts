import { describe, expect, it } from "vitest";
import { fileQuestion } from "./file-meaning.js";
import { handoffMatching } from "./handoffs.js";
import {
  asksToCheck,
  bareItemName,
  checksFor,
  handoffIn,
  mayHoldName,
  namesGivenIn,
  reportsProblem,
  routeSymptom,
  routeSymptoms,
  tidied,
  topicAskedIn,
} from "./router.js";
import { widelyRead } from "./wide-wording.js";
import {
  leadingRoute,
  problemOnly,
  reportsTrouble,
  wordedRoute,
} from "./wording.js";

const readers: Array<[string, (message: string) => unknown]> = [
  ["tidied", tidied],
  ["fileQuestion", fileQuestion],
  ["handoffMatching", handoffMatching],
  ["handoffIn", handoffIn],
  ["routeSymptom", routeSymptom],
  ["routeSymptoms", routeSymptoms],
  ["namesGivenIn", namesGivenIn],
  ["bareItemName", bareItemName],
  ["reportsProblem", reportsProblem],
  ["leadingRoute", (m) => leadingRoute(m, undefined)],
  ["wordedRoute", (m) => wordedRoute(m, undefined)],
  ["wordedRoute, tooltip", (m) => wordedRoute(m, "tooltip")],
  ["wordedRoute, workflow", (m) => wordedRoute(m, "workflow")],
  ["problemOnly", problemOnly],
  ["reportsTrouble", reportsTrouble],
  ["mayHoldName", mayHoldName],
  ["asksToCheck", asksToCheck],
  ["checksFor", checksFor],
  ["topicAskedIn", topicAskedIn],
  ["widelyRead", widelyRead],
];

// Each makes one of the patterns try many ways to split the same text.
const repeated: Array<[start: string, unit: string]> = [
  ["what's a.js\t", "used for\t"],
  ["hi", "  hi"],
  ["", " "],
  ["", "please "],
  ["the workflow ", "\t"],
  ["the workflow Close the books", " "],
  ["step 2 of ", "the "],
  ["", "the workflow "],
  ["when i ", " when i a"],
  ["apty ", " not"],
  ["first load ", " not first load"],
  ["", " navigate not switch to another page"],
  ["", " migrating from apty 4 to 5"],
];

describe("long repeated wording", () => {
  it.each(
    readers,
  )("%s reads it in time that does not explode", (_name, read) => {
    const started = performance.now();
    for (const [start, unit] of repeated) {
      read(`${start}${unit.repeat(Math.ceil(3000 / unit.length))} zq\u0001`);
    }
    expect(performance.now() - started).toBeLessThan(1_000);
  });
});

describe("how an item is drawn", () => {
  it("reads text outside its box and changed buttons as the look", () => {
    for (const said of [
      "the text overflows the bubble",
      "the wording is cut off at the bottom",
      "the buttons turned grey",
    ]) {
      expect(leadingRoute(said, "tooltip"), said).toBe("LOOK");
    }
    expect(reportsTrouble("the text spills over the border")).toBe(true);
  });

  it("asks why, not how, when the message wants to find out why", () => {
    expect(reportsProblem("could we see why the widget is not loading")).toBe(
      true,
    );
    expect(reportsProblem("could we see how the widget is loaded")).toBe(false);
  });
});
