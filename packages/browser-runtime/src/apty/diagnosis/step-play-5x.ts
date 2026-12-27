/**
 * How a 5.x workflow step plays (SE flow WP8, Steps group, S-STEP): the
 * rows added to the element check for a workflow step.
 *
 * apty-dap @3f3adba, under `packages/libs/client/`:
 * - waiting: one attempt, then `timeout / 1000` attempts 1 s apart; the
 *   timeout is `optionalTimeOut` only when `enableOptional`, else, from
 *   5.2.4 (a2d73e67, owner B8), the application's
 *   `widgetConfig.workflow.workflowWaitTime`, 8 s when unset
 *   (`tool-items-schema/src/mappers/flow-step.mapper.ts:47-50@a2d73e67`;
 *   `application.mapper.ts:54`, `constants/workflow.ts:5`). Admin gives a new
 *   application 15 s (`packages/apps/core-service/src/accounts/application-config/application-config.service.ts:52`).
 *   Before 5.2.4 it was 5 s for every application;
 * - then an optional step is skipped, any other shows as broken, and the
 *   broken card recovers once the element appears (`ipc.service.ts:354-369`);
 * - advance: each `advanceOn` value listens for its event; a click listens
 *   for the application's `workflowAdvanceOnClickEventType` (missing means
 *   click); an unknown value is the Next button
 *   (`tool-items-content-script/src/common/tool-items/flows/use-flow-step-advance-on.controller.ts:20-94`;
 *   `shared/core/src/types/workflow-step.ts:48-57`);
 * - split: the rule is tried 5 times, 1 s apart, `waitForSplit` unused;
 *   never true goes to `order + 1` (W5-51);
 * - frames: each `iframePath` level must match a ready, rendered iframe
 *   (`utilities/src/dom/filter-iframe-tool-items.ts:35-102`);
 * - the published element is mapped by `mapElementIdentification`
 *   (`tool-items-schema/src/mappers/flow-step.mapper.ts:163`,
 *   `element-identification.mapper.ts:8-60`): its frame path is
 *   `iframesPath` (none for a custom script), its screen token is the
 *   element's own `screenToken` for a picked or jQuery element only, and its
 *   containers are always `[]`;
 * - the element must be on its captured screen when both the element has a
 *   token and the application a `screenTokenFunction`
 *   (`element-identification/src/scope.ts:113-141`): a customer function
 *   the Agent never runs, unless it returns one literal (A-3);
 * - its containers must score at least 0.75 (W5-43), which an empty list
 *   always does (agent-core `containersScorePasses`).
 */
import {
  CONTAINER_THRESHOLD_5X,
  constantScreenToken,
  containersScorePasses,
  hasRedactionPlaceholder,
  releaseAtLeast,
  SPLIT_WAIT_FROM,
  STEP_WAIT_TIME_FROM,
  splitAttempts,
} from "@apty/agent-core";
import { card5x } from "./cards-5x.js";
import {
  fileOf,
  jsonOf,
  labelOf,
  localJsonOf,
  makeGate,
  type Rec,
  records,
  resolveItems,
  text,
} from "./pack-kit.js";
import { stepsFileName5x, stepsGroup5x } from "./steps-5x.js";
import type {
  Cause,
  ClientEvidence,
  DiagnosisResult,
  GateResult,
} from "./types.js";

/** Players before STEP_WAIT_TIME_FROM only. */
const DEFAULT_TIMEOUT_S = 5;
/** `DEFAULT_WORKFLOW_WAIT_TIME`, the 5.2.4 player's wait with no workflowWaitTime (`constants/workflow.ts:5`). */
const DEFAULT_WORKFLOW_WAIT_S = 8;

/** The default step wait: one number when the release decides it, else the 5.2.4 one and the older one. */
function requiredStepWait(evidence: ClientEvidence): {
  seconds: number;
  olderSeconds?: number;
} {
  const workflow = (
    (
      (jsonOf(evidence, "app-data.json") as Rec | undefined)?.config as
        | Rec
        | undefined
    )?.widgetConfig as Rec | undefined
  )?.workflow as Rec | undefined;
  const authored = workflow?.workflowWaitTime;
  const current =
    typeof authored === "number" ? authored : DEFAULT_WORKFLOW_WAIT_S;
  const fromRelease = evidence.playerRelease
    ? releaseAtLeast(evidence.playerRelease, STEP_WAIT_TIME_FROM)
    : undefined;
  if (fromRelease === true) return { seconds: current };
  if (fromRelease === false || current === DEFAULT_TIMEOUT_S) {
    return { seconds: DEFAULT_TIMEOUT_S };
  }
  return { seconds: current, olderSeconds: DEFAULT_TIMEOUT_S };
}

/**
 * ST5-03: a Workflow wait time out of range. The player tries once, then
 * runs `retryOperation` with `maxAttempts: wait / 1000`, whose first try is
 * at once and the rest 1 s apart while `attempt <= maxAttempts`, with no
 * wait after the last (`ipc.service.ts:355-392`, `retry-operation.ts:55-76`):
 * ⌊wait⌋ − 1 s of waiting, so below 2 s (1.5 through the API) none.
 * Admin accepts 0 (`WidgetConfiguration.tsx:636`).
 */
function waitTimeGate(
  evidence: ClientEvidence,
  step: Rec,
  stepOrder: number | undefined,
): GateResult | undefined {
  if (
    step.enableOptional === true &&
    typeof step.optionalTimeOut === "number"
  ) {
    return undefined;
  }
  const authored = (
    (
      (
        (jsonOf(evidence, "app-data.json") as Rec | undefined)?.config as
          | Rec
          | undefined
      )?.widgetConfig as Rec | undefined
    )?.workflow as Rec | undefined
  )?.workflowWaitTime;
  if (typeof authored !== "number" || (authored >= 2 && authored <= 120)) {
    return undefined;
  }
  const fromRelease = evidence.playerRelease
    ? releaseAtLeast(evidence.playerRelease, STEP_WAIT_TIME_FROM)
    : undefined;
  if (fromRelease === false) return undefined;
  const params = { step: stepOrder ?? "?", seconds: authored };
  if (authored > 120) {
    return gate(
      "step-timing",
      "info",
      "ST5-03",
      "stepWaitLong",
      `The application's Workflow wait time is ${authored} s: a step whose element is missing shows nothing for that long before it shows as broken.`,
      params,
    );
  }
  const detail = `The application's Workflow wait time is ${authored} s, which is effectively no wait: the player looks for a step's element at once and then once a second, stopping after its last try with no wait after it, so it waits the whole seconds of the wait time minus 1 s, and every step whose element is not on the page the moment it starts is broken at once.`;
  return fromRelease === true
    ? gate("step-timing", "fail", "ST5-03", "stepWaitTooShort", detail, params)
    : gate(
        "step-timing",
        "unknown",
        "ST5-03",
        "stepWaitTooShortByRelease",
        `${detail} This holds on players from ${STEP_WAIT_TIME_FROM}; older ones wait ${DEFAULT_TIMEOUT_S} s.`,
        params,
      );
}

/** The step wait in words, for the "check the timing" line. */
export function stepWaitText5x(evidence: ClientEvidence, step: Rec): string {
  const { seconds, olderSeconds } = stepWait5x(evidence, step);
  return olderSeconds === undefined
    ? `${seconds} s`
    : `${seconds} s (${olderSeconds} s on players before ${STEP_WAIT_TIME_FROM})`;
}

/** The wait a step's element gets before the player skips it (optional) or calls it broken. */
export function stepWait5x(
  evidence: ClientEvidence,
  step: Rec,
): { seconds: number; olderSeconds?: number } {
  // flow-step.mapper.ts:47-50: an optional step's own timeout, when set, replaces the default wait.
  return step.enableOptional === true &&
    typeof step.optionalTimeOut === "number"
    ? { seconds: step.optionalTimeOut }
    : requiredStepWait(evidence);
}

/** How often a split checks its rule: 5 times before SPLIT_WAIT_FROM; from it, the split's own wait (5 to 60 s). */
function splitTries(
  waitForSplit: unknown,
  release: string | undefined,
): string {
  const fromRelease = release
    ? releaseAtLeast(release, SPLIT_WAIT_FROM)
    : undefined;
  const tries = splitAttempts(waitForSplit);
  if (fromRelease === false || tries === 5) {
    return fromRelease === false
      ? "The rule is tried 5 times, 1 s apart (this player does not use the authored wait)"
      : "The rule is tried 5 times, 1 s apart";
  }
  return fromRelease === true
    ? `The rule is tried ${tries} times, 1 s apart (the split's wait)`
    : `The rule is tried ${tries} times, 1 s apart, on players from ${SPLIT_WAIT_FROM} (the split's wait), and 5 times on older ones; which applies depends on the Apty player's version`;
}

const EVENT: Record<string, string> = {
  MOUSE_RIGHT_CLICK: "a right-click on the element",
  MOUSEOVER_ELEMENT: "the pointer moving over the element",
  CHANGE_ELEMENT: "a change of the element's value",
  INPUT_ELEMENT: "typing in the element",
};

const gate = (
  id: GateResult["id"],
  status: GateResult["status"],
  ruleId: GateResult["ruleId"],
  reason: GateResult["reason"],
  detail: string,
  params: GateResult["params"] = {},
) => makeGate(card5x(ruleId), id, status, ruleId, reason, detail, params);

/**
 * `WorkflowAdvanceOnClickEventSchema` (`types/workflow-step.ts:37-45`): any
 * other value, a missing one included, parses as a click.
 */
const CLICK_EVENT: Readonly<Record<string, string>> = {
  mousedown: "mouse press",
  click: "click",
  mouseup: "mouse release",
};

/**
 * What moves a step on, as the player listens for it.
 * @internal
 */
export function advanceText(advanceOn: unknown, clickEvent: unknown): string {
  const values = Array.isArray(advanceOn) ? advanceOn : [];
  const click = CLICK_EVENT[String(clickEvent)] ?? "click";
  const parts = (values.length > 0 ? values : ["CLICK_NEXT"]).map((value) =>
    value === "CLICK_ELEMENT"
      ? `a ${click} on the element`
      : (EVENT[String(value)] ?? "the Next button"),
  );
  return [...new Set(parts)].join(" or ");
}

/**
 * The step-play rows for the workflow step the SE names, for a 5.x workflow.
 * @internal
 */
export function stepPlayGates(
  evidence: ClientEvidence,
  workflow: Rec,
  stepOrder: number | undefined,
): GateResult[] {
  const gates: GateResult[] = [];
  const name = stepsFileName5x(workflow);
  const file = name ? fileOf(evidence, name) : undefined;
  if (!file || file.status !== "ok") return gates;
  const step = records(file.json).find((s) => s.order === stepOrder);
  if (!step) return gates;

  const optional = step.enableOptional === true;
  const wait = stepWait5x(evidence, step);
  const timeout = wait.seconds;
  const tries = (seconds: number) =>
    seconds < 2
      ? "is looked for at once only, with no wait"
      : `is looked for at once, then every second for ${Math.floor(seconds) - 1} s`;
  const after = optional
    ? "the step is skipped"
    : 'it shows "Step broken", which clears as soon as the element appears';
  gates.push(
    gate(
      "step-timing",
      "info",
      "ST5-03",
      wait.olderSeconds !== undefined
        ? optional
          ? "stepWaitOptionalByRelease"
          : "stepWaitBrokenByRelease"
        : optional
          ? "stepWaitOptional"
          : "stepWaitBroken",
      wait.olderSeconds === undefined
        ? `Step ${stepOrder} ${tries(timeout)}; if its element is not found, ${after}.`
        : `Step ${stepOrder} ${tries(timeout)} on players from ${STEP_WAIT_TIME_FROM} (${Math.max(0, Math.floor(wait.olderSeconds) - 1)} s on older ones); if its element is not found, ${after}. Which applies depends on the Apty player's version.`,
      {
        step: stepOrder ?? "?",
        seconds: timeout,
        ...(wait.olderSeconds === undefined
          ? {}
          : { olderSeconds: wait.olderSeconds }),
      },
    ),
  );

  const range = waitTimeGate(evidence, step, stepOrder);
  if (range) gates.push(range);

  // application.mapper.ts:47: the player reads it from the widget's workflow settings.
  const clickEvent = (
    (
      (
        (jsonOf(evidence, "app-data.json") as Rec | undefined)?.config as
          | Rec
          | undefined
      )?.widgetConfig as Rec | undefined
    )?.workflow as Rec | undefined
  )?.workflowAdvanceOnClickEventType;
  gates.push(
    gate(
      "step-advance",
      "info",
      "ST5-04",
      "stepAdvance",
      `Step ${stepOrder} moves on with ${advanceText(step.advanceOn, clickEvent)}.`,
      {
        step: stepOrder ?? "?",
        how: advanceText(step.advanceOn, clickEvent),
      },
    ),
  );

  const element = step.element as Rec | undefined;
  const type = element?.identificationType;
  const frames =
    type !== "CUSTOM_SCRIPT" && Array.isArray(element?.iframesPath)
      ? (element.iframesPath as unknown[]).length
      : 0;
  if (frames > 0) {
    gates.push(
      gate(
        "step-frames",
        "unknown",
        "ST5-05",
        "stepInFrames",
        `Step ${stepOrder}'s element is inside ${frames} frame level(s): each must be a loaded, visible iframe matching the recorded path.`,
        { step: stepOrder ?? "?", count: frames },
      ),
    );
  }

  const split = step.splitStep as Rec | undefined;
  const splitRule = text(split?.ruleId);
  if (splitRule) {
    const result = evidence.ruleEval?.results[splitRule];
    const ruleName = evidence.ruleEval?.names[splitRule] ?? splitRule;
    gates.push(
      gate(
        "step-split",
        result === undefined || result === "unknown" ? "unknown" : "info",
        "ST5-06",
        "stepSplit",
        `Step ${stepOrder} branches on the rule "${ruleName}"${result === true ? ", true on this page now" : result === false ? ", false on this page now" : ""}: ${split?.endWorkflow === true ? "when it is true the workflow ends" : "when it is true the run jumps to the split's target"}. ${splitTries(split?.waitForSplit, evidence.playerRelease)}; if it is never true, the run goes to step ${typeof stepOrder === "number" ? stepOrder + 1 : "order + 1"}.`,
        { step: stepOrder ?? "?", rule: ruleName },
      ),
    );
  }

  // The tokens as published, compared here and never written into a row.
  const localElement = records(localJsonOf(file)).find(
    (s) => s.order === stepOrder,
  )?.element as Rec | undefined;
  const appData = fileOf(evidence, "app-data.json");
  const localConfig =
    appData.status === "ok"
      ? ((localJsonOf(appData) as Rec | undefined)?.config as Rec | undefined)
      : undefined;
  const screenToken =
    type === "ELEMENT_PICKER" || type === "JQUERY_SELECTION"
      ? text(localElement?.screenToken)
      : undefined;
  const tokenFunction = text(
    (localConfig?.domConfig as Rec | undefined)?.screenTokenFunction,
  );
  const constant =
    screenToken && tokenFunction && !hasRedactionPlaceholder(screenToken)
      ? constantScreenToken(tokenFunction)
      : undefined;
  gates.push(
    constant
      ? constant.token === screenToken
        ? gate(
            "step-screen-token",
            "pass",
            "ST5-08",
            "stepScreenConstantMatch",
            `The application's screen-token function gives the same token on every screen, and it is the one step ${stepOrder}'s element was captured with, so the screen does not stop the step.`,
            { step: stepOrder ?? "?" },
          )
        : gate(
            "step-screen-token",
            "fail",
            "ST5-08",
            "stepScreenConstantOther",
            `The application's screen-token function gives the same token on every screen, and it is not the one step ${stepOrder}'s element was captured with, so the player never finds the element on any screen and the step does not attach.`,
            { step: stepOrder ?? "?" },
          )
      : screenToken && tokenFunction
        ? gate(
            "step-screen-token",
            "unknown",
            "ST5-08",
            "stepScreenToken",
            `Step ${stepOrder}'s element was captured on a screen the application tells apart: the application's own screen-token function must give the same token on this page, or the step does not attach. The Agent does not run the customer's function.`,
            { step: stepOrder ?? "?" },
          )
        : gate(
            "step-screen-token",
            "pass",
            "ST5-08",
            "stepScreenUnguarded",
            screenToken
              ? "The application has no screen-token function, so the element's captured screen is not checked."
              : "The element has no captured screen token, so any screen can show it.",
            { step: stepOrder ?? "?" },
          ),
  );
  // The mapper records no containers for a published step, so the score passes.
  const containers: string[] = [];
  gates.push(
    gate(
      "step-element-conditions",
      containersScorePasses(containers, CONTAINER_THRESHOLD_5X)
        ? "pass"
        : "fail",
      "ST5-07",
      "stepContainersNone",
      `The player maps every published step with no containers, so step ${stepOrder}'s container score (at least 0.75) does not stop it. Even recorded containers would pass when missing from the page: the player counts only an empty container against the score.`,
      { step: stepOrder ?? "?" },
    ),
  );
  return gates;
}

/**
 * Splits whose target the player cannot reach: a jump inside the workflow
 * to a step that is not there restarts at the start step (W5-67:
 * `workflow-engine.service.ts:333-347`), and a hand-off to a workflow not
 * in `workflow.json` keeps the run on the split step (W5-66: `:313-324`).
 * A jump stays in the workflow when its `flowId` is the workflow's
 * `sourceId` (`workflow-step.service.ts:88-127`); step targets are
 * `sourceId`s (`flow-step.mapper.ts:52-56`).
 * @internal
 */
export function splitTargetCauses(
  evidence: ClientEvidence,
  workflow: Rec,
  name: string,
): { gates: GateResult[]; causes: Cause[] } {
  const gates: GateResult[] = [];
  const causes: Cause[] = [];
  const stepsFile = stepsFileName5x(workflow);
  const file = stepsFile ? fileOf(evidence, stepsFile) : undefined;
  if (!file || file.status !== "ok") return { gates, causes };
  const steps = records(file.json);
  const stepIds = new Set(steps.map((s) => text(s.sourceId)).filter(Boolean));
  const workflows = new Set(
    records(jsonOf(evidence, "workflow.json"))
      .map((w) => text(w.sourceId))
      .filter(Boolean),
  );
  const sourceId = text(workflow.sourceId);
  for (const step of steps) {
    const split = step.splitStep as Rec | undefined;
    if (!split || split.endWorkflow === true) continue;
    const flowId = text(split.flowId);
    const target = text(split.stepId);
    const order = typeof step.order === "number" ? step.order : "?";
    const add = (
      ruleId: "ST5-09" | "ST5-10",
      reason: GateResult["reason"],
      summary: string,
      fix: string,
    ) => {
      gates.push(
        gate("step-split", "fail", ruleId, reason, summary, {
          name,
          step: order,
        }),
      );
      causes.push({
        ruleId,
        cardPageId: card5x(ruleId),
        params: { name, step: order },
        summary,
        fix,
        evidence: [
          `${file.name}: step ${order} splitStep → ${flowId === sourceId ? "this workflow" : "another workflow"}`,
        ],
      });
    };
    if (flowId === sourceId) {
      if (target && !stepIds.has(target)) {
        add(
          "ST5-09",
          "splitJumpMissing",
          `The split at step ${order} of "${name}" jumps to a step that is not in the workflow, so the run restarts at the start step instead.`,
          "In Studio, point the split at an existing step and publish again.",
        );
      }
    } else if (flowId && !workflows.has(flowId)) {
      add(
        "ST5-10",
        "splitHandOffMissing",
        `The split at step ${order} of "${name}" hands off to a workflow that is not published here, so the run stays on step ${order}.`,
        "In Studio, point the split at a published workflow, or publish that workflow here.",
      );
    }
  }
  return { gates, causes };
}

/**
 * The element check's result for a 5.x workflow step with the Steps rows
 * added: the order gap (ST5-01), a run with no start (LC5-01), and how the named step waits, advances,
 * branches and sits in frames.
 */
export function withStepPlay5x(
  result: DiagnosisResult,
  evidence: ClientEvidence,
  query: string | undefined,
  stepOrder: number | undefined,
): DiagnosisResult {
  if (!query) return result;
  const [workflow, ...others] = resolveItems(
    records(jsonOf(evidence, "workflow.json")),
    query,
  );
  if (!workflow || others.length > 0) return result;
  const name = labelOf(workflow);
  const steps = stepsGroup5x(evidence, workflow, name);
  const splits = splitTargetCauses(evidence, workflow, name);
  const played = stepPlayGates(evidence, workflow, stepOrder);
  const gap = [
    ...steps.causes.filter(
      (c) => c.ruleId === "ST5-01" || c.ruleId === "LC5-01",
    ),
    ...splits.causes,
    ...played
      .filter((g) => g.reason === "stepWaitTooShort")
      .map(
        (g): Cause => ({
          ruleId: g.ruleId,
          cardPageId: g.cardPageId,
          params: g.params,
          summary: g.detail,
          fix: "In Admin > Application settings > Widget > Preferences, set “Workflow wait time (in seconds)” to how long a step should wait for its element, for example 5 to 60 s; it must be more than 1 s to wait at all, and new applications start at 15. Saving republishes the settings.",
          evidence: [
            `app-data.json: config.widgetConfig.workflow.workflowWaitTime = ${String(g.params.seconds)}`,
          ],
        }),
      ),
    ...played
      .filter((g) => g.ruleId === "ST5-08" && g.status === "fail")
      .map(
        (g): Cause => ({
          ruleId: g.ruleId,
          cardPageId: g.cardPageId,
          params: g.params,
          summary: g.detail,
          fix: "Recapture the element so it records this application's token, or fix the screen-token function in the application's DOM settings, and publish.",
          evidence: [
            "app-data.json: config.domConfig.screenTokenFunction is constant",
          ],
        }),
      ),
  ];
  const gates = [
    ...steps.gates.filter(
      (g) => (g.id === "steps" || g.id === "start-step") && g.status === "fail",
    ),
    ...played,
    ...splits.gates,
  ];
  if (gates.length === 0) return result;
  const causes = [...result.verdict.causes, ...gap];
  return {
    ...result,
    gates: [...result.gates, ...gates],
    verdict:
      gap.length > 0 && result.verdict.causes.length === 0
        ? {
            ...result.verdict,
            status: "cause_found",
            headline: gap[0]?.summary ?? result.verdict.headline,
            causes,
          }
        : { ...result.verdict, causes },
  };
}
