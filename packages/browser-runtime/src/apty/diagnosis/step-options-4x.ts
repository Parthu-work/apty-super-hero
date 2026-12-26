/**
 * How a 4.x step moves on, and what it draws around its element (Phase 4,
 * F4-94, F4-95). Paths are under apty-assist `player3.0/src/` at
 * `rc-4.29.20`; bbb4cbc reads the same.
 * - every value of `multipleAdvanceOn` (else `[advanceOn]`,
 *   `shared/helpers/decision-point.helpers.ts:389-390`) listens for its own
 *   event on the step's element (`services/play-flow.service.ts:124-160`);
 *   CLICK_NEXT is the balloon's Next or Done button
 *   (`components/tools-ui/play-flow/play-flow.component.tsx:206-218`);
 * - a click also listens for the application's `workflowClickAdvanceOn`,
 *   mousedown when unset, and moves on at the first of the two;
 * - `spotlight` is Studio's Highlight Options: 1 or unset draws nothing, 2 a
 *   solid border, 3 a blinking one, 4 dims the rest of the page
 *   (`components/tools-ui/play-flow/spot-light/spot-light.component.tsx:36-143`).
 */
import type { CheckGroup } from "@apty/agent-core";
import type { Finding } from "./check-group.js";
import { isRec, jsonOf, type Rec, records, text, texts } from "./pack-kit.js";
import type { ClientEvidence, RuleId } from "./types.js";

const EVENT: Record<string, string> = {
  CLICK_NEXT: "the balloon's Next button",
  MOUSE_RIGHT_CLICK: "a right-click on the element",
  MOUSEOVER_ELEMENT: "the pointer moving over the element",
  CHANGE_ELEMENT: "a change of the element's value",
  INPUT_ELEMENT: "typing in the element",
};

const HIGHLIGHT: Record<string, string> = {
  "2": "a solid border",
  "3": "a blinking border",
  "4": "the rest of the page dimmed",
};

function clickEvent4x(evidence: ClientEvidence): string {
  const appData = jsonOf(evidence, "app-data.json");
  const config = isRec(appData) && isRec(appData.config) ? appData.config : {};
  return (
    text(
      isRec(config.customConfig) && config.customConfig.workflowClickAdvanceOn,
    ) ?? "mousedown"
  );
}

const advanceValues = (step: Rec): string[] =>
  Array.isArray(step.multipleAdvanceOn)
    ? texts(step.multipleAdvanceOn)
    : texts([step.advanceOn]);

const base = (condition: string, subject: string) => ({
  ruleId: `FL4-${condition}` as RuleId,
  condition,
  group: "Steps" as CheckGroup,
  subject,
});

function advanceFinding(step: Rec, where: string, click: string): Finding {
  const row = base("F4-94", String(step.id));
  const values = advanceValues(step);
  const known = values.filter((v) => v === "CLICK_ELEMENT" || EVENT[v]);
  const floating = step.stepType === "Floating";
  const live = floating ? known.filter((v) => v === "CLICK_NEXT") : known;
  const button = isRec(step.customButton) || records(step.CTA).length > 0;
  const evidence = [
    `${where}: multipleAdvanceOn = ${values.join(", ") || "(none)"}`,
  ];
  if (live.length === 0) {
    return {
      ...row,
      label: button
        ? `${where} moves on only by its own buttons`
        : `${where} has nothing that moves it on`,
      status: button ? "info" : "fail",
      reason: `${floating && known.length > 0 ? `${where} is a floating step, so it has no element for its Advance on setting to listen to` : `${where} has no Advance on setting the player knows`}, and without "Click on Next" its balloon has no Next button${button ? "" : ", so the workflow stays on it"}.`,
      ...(button
        ? {}
        : {
            fix: 'In 4.x Studio, set the step\'s Advance on (for example "Click on Next"), publish and reload.',
          }),
      evidence,
    };
  }
  const names = live.map((v) =>
    v === "CLICK_ELEMENT"
      ? click === "click"
        ? "a click on the element"
        : `a click on the element (at its ${click}, or the click)`
      : EVENT[v],
  );
  return {
    ...row,
    label: `${where} moves on at ${names.join(", or ")}`,
    status: "info",
    reason: live.includes("CLICK_ELEMENT")
      ? `The application's click-advance setting (customConfig.workflowClickAdvanceOn) is ${click}: the step moves on at the first of ${click === "click" ? "the element's clicks" : `the element's ${click} and click events`}. If the page stops those events or replaces the element before they arrive, the step stays; choose another event there, or let the step advance on Next.`
      : "Only these move the step on; any other action on the page leaves it where it is.",
    evidence,
  };
}

/** The rows for the step asked about; with none named, only the steps nothing moves on, and one row on highlights. */
export function stepOptionFindings4x(
  evidence: ClientEvidence,
  flowId: string,
  steps: readonly Rec[],
  asked: number | undefined,
): Finding[] {
  const click = clickEvent4x(evidence);
  const out: Finding[] = [];
  steps.forEach((step, i) => {
    if (
      step.isDecisionPoint ||
      (!Array.isArray(step.multipleAdvanceOn) && !text(step.advanceOn)) ||
      (asked !== undefined && asked !== i + 1)
    )
      return;
    const advance = advanceFinding(step, `Step ${i + 1}`, click);
    if (asked !== undefined || advance.status === "fail") out.push(advance);
  });
  const attached = steps.flatMap((step, i) =>
    step.stepType === "Floating" ||
    step.isDecisionPoint ||
    (asked !== undefined && asked !== i + 1)
      ? []
      : [{ n: i + 1, drawn: HIGHLIGHT[String(step.spotlight ?? "")] }],
  );
  const none = attached.filter((s) => !s.drawn).map((s) => s.n);
  if (asked !== undefined && attached[0]) {
    const { n, drawn } = attached[0];
    out.push({
      ...base("F4-95", String(steps[n - 1]?.id)),
      label: `Step ${n}'s Highlight Options: ${drawn ?? "none, so nothing is drawn around its element"}`,
      status: "info",
    });
  } else if (none.length > 0) {
    out.push({
      ...base("F4-95", flowId),
      label: `${none.length === 1 ? `Step ${none[0]} draws` : `Steps ${none.join(", ")} draw`} no highlight around ${none.length === 1 ? "its" : "their"} element (Highlight Options)`,
      status: "info",
    });
  }
  return out;
}
