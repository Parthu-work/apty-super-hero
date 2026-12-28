import type { CheckGroup, SymptomId } from "../apty/coverage/symptoms.js";
import type { ChecklistRow } from "./rows.js";

const AS_USER =
  "Sign in as a user who has the problem, open the same page, and run the checks again: segments and rules were decided for the user in this tab.";
const AT_THE_MOMENT =
  "Bring the page to the moment where it should show, with any menu, tab or dialog open, leave it there, and run the checks again: an element that is not on the page yet cannot be found.";

/**
 * The step most likely to show the cause when the files and this page show
 * none: what the run could not see for that complaint.
 */
const LEFT: Partial<Record<SymptomId, string>> = {
  "S-WIDGET":
    "Open the same page in a private window with only Apty's extension allowed. If the widget shows there, another extension or the page's stored data hides it; if not, run the checks in that window.",
  "S-LIST": AS_USER,
  "S-AUTO":
    "Reload the page where it should start, do what should start it, and run the checks again right after: the start itself was not seen.",
  "S-LAUNCH":
    "Start the workflow once in this tab, stay on the page where nothing opens, and run the checks again: the start itself was not seen.",
  "S-STEP":
    "Play the workflow to that step, leave it there, and run the checks again: a step's element can be looked for only while its page is open.",
  "S-TOOLTIP": AT_THE_MOMENT,
  "S-LAUNCHER": AT_THE_MOMENT,
  "S-VALIDATION":
    "Open the form, type the wrong value and leave it there, then run the checks again: the check on the typed value was not seen.",
  "S-ANNOUNCE":
    "Run the checks again signed in as a user who has the problem: what that user has already closed or accepted is not in the published files.",
  "S-CHECKLIST": AS_USER,
  "S-KC":
    "Open the content's own address in a new tab as the same user. If it does not open there either, the site that hosts it is the cause.",
  "S-LOCALE":
    "Choose the language in the widget, reload, and run the checks again: the language the player uses is kept in the browser.",
  "S-ONBOARD": AS_USER,
  "S-LINK":
    "Paste the link into a new tab, wait until the page has loaded, and run the checks there: the opening itself was not seen.",
  "S-SAVE":
    "Turn Apty's extension off and do the same again. If it still fails, Apty is not the cause; if it works, turn it on and run the checks right after it fails.",
  "S-SCRIPT":
    "Open the browser's Console, do what should run the script, and look for an error with the script's text: the files show the script, not what it does on the page.",
  "S-LOOK":
    "Leave the item open where it looks wrong and run the checks again: how it is drawn can be read only while it is on the page.",
};

const ANY =
  "Make it happen once more in this tab and run the checks again right after: what happened before the run was not seen.";

export const leftToDo = (symptoms: readonly SymptomId[]): string =>
  symptoms.map((s) => LEFT[s]).find((text) => text !== undefined) ?? ANY;

/** With one of these true no Apty content shows on the page at all. */
const STOPS_EVERYTHING: ReadonlySet<string> = new Set([
  "WNV-00",
  "WNV-01",
  "WNV-02",
  "WNV-03",
  "W4X-01",
  "W4X-02",
  "LD5-01",
]);

/** The cause that hides every other one until it is fixed, when there are others. */
export const hidesTheRest = <T extends { ruleId: string }>(
  issues: readonly T[],
): T | undefined =>
  new Set(issues.map((c) => c.ruleId)).size > 1
    ? issues.find((c) => STOPS_EVERYTHING.has(c.ruleId))
    : undefined;

/** The groups with a check that passed and none that failed, in the order they ran. */
export function groupsFine(rows: readonly ChecklistRow[]): CheckGroup[] {
  const failed = new Set(
    rows.filter((r) => r.status === "fail").map((r) => r.group),
  );
  return [
    ...new Set(
      rows
        .filter((r) => r.status === "pass" && !failed.has(r.group))
        .map((r) => r.group),
    ),
  ];
}
