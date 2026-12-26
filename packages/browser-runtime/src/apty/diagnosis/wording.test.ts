import { describe, expect, it } from "vitest";
import { fileQuestion } from "./file-meaning.js";
import { handoffMatching } from "./handoffs.js";
import {
  asksToCheck,
  bareItemName,
  handoffIn,
  mayHoldName,
  namesGivenIn,
  reportsProblem,
  routeSymptom,
  routeSymptoms,
  tidied,
} from "./router.js";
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
];

// Each makes one of the patterns try many ways to split the same text.
const repeated: Array<[start: string, unit: string]> = [
  ["what's a.js\t", "used for\t"],
  ["hi", "  hi"],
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
