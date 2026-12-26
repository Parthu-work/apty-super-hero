/**
 * Studio element capture (CAP): when an SE says Studio cannot pick an
 * element, picks the wrong one, or captures a selector that later breaks,
 * the 5.x selector check also reads, in the frame where the player finds
 * the element, what Studio's picker makes of it (`captureFacts`): the
 * selector it would capture under the tenant's DOM settings, the Ignore
 * Selector condition that takes away an attribute it would otherwise use,
 * and whether a click can reach the element. Rows say which of these it is;
 * what is left is Studio's own state, which the page cannot show.
 */
import {
  type CaptureFacts,
  type CaptureRequest,
  compileDomConfig,
  type DomConfigSchema,
  toDomConfigSchema,
} from "@apty/dom-snapshot";
import type { ElementProbe, FrameProbe } from "../element-probe.js";
import { CARD_5X, PAGE_5X } from "./cards-5x.js";
import type { Finding } from "./check-group.js";
import { fileOf, localJsonOf, makeGate, type Rec } from "./pack-kit.js";
import type {
  Cause,
  ClientEvidence,
  GateReason,
  GateResult,
  GateStatus,
  NextCheck,
  Params,
  RuleId,
} from "./types.js";

const cardOfCapture = (ruleId: RuleId): string =>
  CARD_5X[ruleId] ?? PAGE_5X.selector;
const APP_DATA = "app-data.json";

export interface CaptureFinding {
  gates: GateResult[];
  causes: Cause[];
  candidates: Cause[];
  nexts: NextCheck[];
}

/**
 * The DOM config the 5.x player builds its selection options from:
 * app-data's `config.domConfig` (apty-dap `application.mapper.ts:10-34`);
 * the schema's defaults when it has none. Undefined when app-data was not read.
 */
export function playerDomConfig5x(
  evidence: ClientEvidence,
): DomConfigSchema | undefined {
  const file = fileOf(evidence, APP_DATA);
  if (file.status !== "ok") return undefined;
  const config = (localJsonOf(file) as Rec | null | undefined)?.config as
    | Rec
    | undefined;
  return toDomConfigSchema(config?.domConfig ?? {}) ?? undefined;
}

/** What to ask the frames for one stored element: the facts for the element the player takes. */
export function captureAsk(
  schema: DomConfigSchema,
  element: Rec,
  inputOnly: boolean,
): CaptureRequest {
  const stored =
    element.identificationType === "ELEMENT_PICKER" &&
    typeof element.pickedSelector === "string"
      ? element.pickedSelector
      : undefined;
  return {
    schema,
    ...(inputOnly ? { inputOnly: true } : {}),
    ...(stored !== undefined ? { stored } : {}),
  };
}

function gate(
  status: GateStatus,
  ruleId: RuleId,
  reason: GateReason,
  detail: string,
  params: Params,
  evidence: string[] = [],
): GateResult {
  return makeGate(
    cardOfCapture(ruleId),
    "capture",
    status,
    ruleId,
    reason,
    detail,
    params,
    evidence,
  );
}

function cause(
  ruleId: RuleId,
  params: Params,
  summary: string,
  fix: string,
  evidence: string[],
): Cause {
  return {
    ruleId,
    cardPageId: cardOfCapture(ruleId),
    params,
    summary,
    fix,
    evidence,
  };
}

/**
 * CAP-02: Ignore Selector conditions that do not compile. 5.x stores their
 * source as a function that does not parse, and revives it with no try
 * before every element lookup, in Studio and in the player alike
 * (`selector-config.ts:11-16`, `element-identification.service.ts:42-45`).
 */
export function ignoreRulesFinding(
  schema: DomConfigSchema | undefined,
): CaptureFinding | undefined {
  if (!schema) return undefined;
  const issue = compileDomConfig(schema).issues.find(
    (i) => i.code === "ignore-rules-do-not-parse",
  );
  if (!issue) return undefined;
  const broken = issue.condition;
  const named = broken
    ? ` The first that breaks it: ${broken.key} ${broken.operator} "${broken.value}".`
    : "";
  const detail = `The application's Ignore Selector conditions do not compile: 5.x turns them into a function whose source does not parse, and reading it fails before every element lookup, so Studio's picks and the player's element lookups fail on this application.${named}`;
  const evidence = [
    broken
      ? `${APP_DATA}: domConfig.ignoreElementSelectionConditions: ${broken.key} ${broken.operator} "${broken.value}" does not compile`
      : `${APP_DATA}: domConfig.ignoreElementSelectionConditions does not compile`,
  ];
  const asRegex =
    broken !== undefined &&
    ["contains", "notContains", "regex"].includes(broken.operator);
  const what = broken
    ? asRegex
      ? `the condition ${broken.key} ${broken.operator} "${broken.value}": its value is used as a regular expression and is not a valid one (an empty value, a leading *, or an unclosed bracket or parenthesis)`
      : `the condition ${broken.key} ${broken.operator} "${broken.value}": its value has a backslash that does not form a valid escape, or a line break`
    : "the condition whose value breaks the code (for contains or regex, a value that is not a valid regular expression; for any other, a backslash that does not form a valid escape, or a line break)";
  return {
    gates: [
      gate(
        "fail",
        "CAP-02",
        "ignoreRulesDoNotParse",
        detail,
        broken
          ? { condition: `${broken.key} ${broken.operator} "${broken.value}"` }
          : {},
        evidence,
      ),
    ],
    causes: [
      cause(
        "CAP-02",
        {},
        detail,
        `In Admin > Application settings > DOM Analysis > Ignore selectors, fix or remove ${what}; saving republishes the settings, then reload the page. If the condition is not in your list, it comes from the application type's preset: ask Apty.`,
        evidence,
      ),
    ],
    candidates: [],
    nexts: [],
  };
}

/** CAP-02 as a Scripts row, for a run with no element check (S-ADMIN). */
export function ignoreRulesRow(evidence: ClientEvidence): Finding | undefined {
  const [cause] = ignoreRulesFinding(playerDomConfig5x(evidence))?.causes ?? [];
  if (!cause) return undefined;
  return {
    ruleId: cause.ruleId,
    condition: "CAP-02",
    group: "Scripts",
    label: "The application's Ignore Selector conditions do not compile",
    status: "fail",
    reason: cause.summary,
    fix: cause.fix,
    evidence: cause.evidence,
    subject: "ignore-selector-conditions",
    cardPageId: cause.cardPageId,
  };
}

const empty = (): CaptureFinding => ({
  gates: [],
  causes: [],
  candidates: [],
  nexts: [],
});

/** The frame whose answer is the element the player takes: on the stored frame path, with a match. */
export function chosenFrame(
  probe: ElementProbe,
  depth: number,
): (FrameProbe & { test: NonNullable<FrameProbe["test"]> }) | undefined {
  if (!probe.ok) return undefined;
  return probe.frames.find(
    (f): f is FrameProbe & { test: NonNullable<FrameProbe["test"]> } =>
      f.answered &&
      f.depth === depth &&
      f.test?.onFramePath !== false &&
      (f.test?.matchCount ?? 0) > 0,
  );
}

/** How the check reads the stored element and the application's settings. */
export interface CaptureContext {
  identificationType: string;
  /** The application has a screen-token function. */
  screenTokens: boolean;
  /** DOM settings the Agent cannot replay, so the selector Studio captures is not decided. */
  replayGaps: string[];
  /** The step shows outside the viewport: the player skips its visibility test (AttachedStep.tsx:111-118). */
  skipsHitTest?: boolean;
}

/** The DOM settings the Agent cannot replay when it simulates Studio's capture. */
export function replayGapsOf(schema: DomConfigSchema): string[] {
  return compileDomConfig(schema)
    .issues.filter(
      (issue) =>
        issue.code === "uninterpretable-function" &&
        issue.field !== "screenTokenFunction",
    )
    .map((issue) => issue.field);
}

const LANDS: Record<"inside" | "over" | "parent", (tag: string) => string> = {
  inside: (tag) =>
    `land on a <${tag}> inside it, so Studio picks the <${tag}>; pick it and use Expand to reach the element`,
  over: (tag) =>
    `land on a <${tag}> over it, so Studio picks the <${tag}>; pick a part of the element that is not under it`,
  parent: (tag) =>
    `pass through it (it takes no clicks) and land on a <${tag}> that holds it, so Studio picks the <${tag}>; pick that and use Narrow to reach the element`,
};

/** Expand and Narrow walk up and down from the pick, so they reach the element only from inside it or from its holder. */
const LANDS_FIX: Record<"inside" | "over" | "parent", string> = {
  inside:
    "Pick what the click lands on, then use Studio's Expand to reach the element.",
  over: "Close or move what sits over the element, or click a part of the element it does not cover, then pick again.",
  parent:
    "Pick what the click lands on, then use Studio's Narrow to reach the element.",
};

/**
 * CAP-03: whether Studio's picker can reach the element. A pick takes the
 * topmost element under the pointer and skips Apty's UI; Studio's
 * Not-visible status and the player's visibility share one test
 * (apty-dap `picker.service.ts:210-226`, `element-visibility.service.ts`).
 * `halted`: no pick lands on the element, so the selector rows are moot.
 */
function reachFinding(
  label: string,
  base: Params,
  frame: FrameProbe,
  facts: CaptureFacts,
  context: CaptureContext,
): CaptureFinding & { halted: boolean } {
  const out = { ...empty(), halted: false };
  const reach = facts.reach;
  const fail = (
    reason: GateReason,
    detail: string,
    fix: string,
    params: Params = base,
  ) => {
    const evidence = [`${label}: ${reason}`];
    out.gates.push(gate("fail", "CAP-03", reason, detail, params, evidence));
    out.causes.push(cause("CAP-03", params, detail, fix, evidence));
  };
  const info = (reason: GateReason, detail: string, params: Params = base) =>
    out.gates.push(gate("info", "CAP-03", reason, detail, params));

  if (frame.opaqueScheme) {
    fail(
      "captureOpaqueFrame",
      `${label}: the element is in a ${frame.opaqueScheme}: frame. Studio's scripts run in no ${frame.opaqueScheme}: frame, and a click inside a frame never reaches the page's picker, so nothing in it can be picked.`,
      "Identify the frame element itself with a CSS selector typed in Studio, or use a floating step.",
      { ...base, scheme: frame.opaqueScheme },
    );
    return { ...out, halted: true };
  }
  if (reach.aptyUi) {
    fail(
      "captureAptyUi",
      `${label}: the element is inside Apty's own UI (an element with Apty's ignored class), and the picker skips every click there.`,
      "Pick the application's element under Apty's UI, or close Apty's panel first.",
    );
    return { ...out, halted: true };
  }
  if (reach.noInputField) {
    fail(
      "captureNoInputField",
      `${label}: a validation's pick takes the input field at or above the click, and this element has none, so the pick selects nothing.`,
      "Pick the input, text area, select or editable field the validation checks.",
    );
    return { ...out, halted: true };
  }
  // The step skips the player's visibility test, so Studio's Not visible decides nothing for playback (R1-m9).
  const skips = context.skipsHitTest === true;
  const skipNote =
    " This step is set to show outside the viewport, so the player skips this test and shows it anyway; only Studio shows Not visible.";
  if (reach.cssHidden) {
    const detail = `${label}: the element is hidden by its style (transparent, or visibility: hidden), so Studio shows it as Not visible${skips ? "." : " and the player does not show content on it."} A transparent element can still be picked.${skips ? skipNote : ""}`;
    if (skips) info("captureCssHidden", detail);
    else
      fail(
        "captureCssHidden",
        detail,
        "Pick the element while it shows, or pick the visible element that wraps it.",
      );
  }
  if (reach.hitPoints !== null && reach.hitPoints < 6) {
    const params = {
      ...base,
      points: reach.hitPoints,
      cover: reach.coveredBy ?? "",
    };
    const coverFix =
      "Close or move what covers the element (a dialog, a sticky bar, a transparent overlay) and check again; to pick it meanwhile, click a part of it that is free.";
    const detail = `${label}: only ${reach.hitPoints} of 9 points of the element are free; the rest are under ${reach.coveredBy ? `a <${reach.coveredBy}>` : "another element"}. Studio shows it as Not visible${skips ? "" : " and the player does not show content on it (both need 6 of 9)"}. A click on the covered part picks what covers it.`;
    if (skips) {
      info("captureCovered", `${detail}${skipNote}`, params);
    } else if (reach.coverFixed) {
      // A fixed or sticky cover may clear once the player scrolls the element into view.
      const evidence = [`${label}: captureCovered`];
      out.gates.push(
        gate(
          "unknown",
          "CAP-03",
          "captureCovered",
          `${detail} What covers it is fixed or sticky, and the player scrolls the element into view first, so it may not be covered then.`,
          params,
          evidence,
        ),
      );
      out.candidates.push(cause("CAP-03", params, detail, coverFix, evidence));
    } else {
      fail("captureCovered", detail, coverFix, params);
    }
  }
  const notVisible =
    reach.cssHidden || (reach.hitPoints !== null && reach.hitPoints < 6);
  if (!notVisible) {
    // Out of view, the hit test did not run: open, never a pass (R1-M4).
    out.gates.push(
      reach.hitPoints === null
        ? gate(
            "unknown",
            "CAP-03",
            "captureNotInView",
            `${label}: the element is not in view, so Studio's visibility test was not run. Scroll the element into view and check again.`,
            base,
          )
        : gate(
            "pass",
            "CAP-03",
            "captureVisible",
            `${label}: Studio's visibility test passes: ${reach.hitPoints} of 9 points of the element are free.`,
            { ...base, points: reach.hitPoints },
          ),
    );
  }
  if (reach.pickPoints !== null && reach.pickPoints > 0) {
    info(
      "capturePicks",
      `${label}: a click on the element picks it at ${reach.pickPoints} of 9 points.`,
      { ...base, points: reach.pickPoints },
    );
  }
  if (reach.droppedPoints && reach.droppedPoints > 0) {
    // Studio drops a click whose path holds its ignored class (R2-M8).
    const all = reach.droppedPoints === 9;
    const on = reach.droppedOn ?? "an Apty element";
    const detail = `${label}: ${all ? "every click" : `${reach.droppedPoints} of 9 clicks`} on the element ${all ? "lands" : "land"} on Apty's own UI (<${on}>), which Studio ignores, so ${all ? "it picks nothing there" : "those pick nothing"}.`;
    const fix = `Close or move <${on}> (a player tooltip, launcher or Studio's own panel) so it no longer sits over the element, then pick again.`;
    const params = { ...base, on, points: reach.droppedPoints };
    const evidence = [`${label}: captureAptyUiCover`];
    if (all) {
      fail("captureAptyUiCover", detail, fix, params);
    } else {
      out.gates.push(
        gate(
          "unknown",
          "CAP-03",
          "captureAptyUiCover",
          detail,
          params,
          evidence,
        ),
      );
      out.candidates.push(cause("CAP-03", params, detail, fix, evidence));
    }
  }
  if (reach.pickPoints === 0 && reach.pickedInstead) {
    // The main answer to "Studio picks the wrong element": a candidate (R1-M4).
    const { tag, relation } = reach.pickedInstead;
    const detail = `${label}: clicks on the element ${LANDS[relation](tag)}.`;
    const params = { ...base, tag, relation };
    const evidence = [`${label}: captureLandsElsewhere`];
    out.gates.push(
      gate(
        "unknown",
        "CAP-03",
        "captureLandsElsewhere",
        detail,
        params,
        evidence,
      ),
    );
    out.candidates.push(
      cause("CAP-03", params, detail, LANDS_FIX[relation], evidence),
    );
  }
  if (reach.drawing) {
    info(
      "captureDrawing",
      `${label}: the element is a <${reach.drawing}> drawing. Studio picks it with no text or label, and a selector on a drawing's parts breaks when the icon changes; picking its clickable parent is steadier.`,
      { ...base, drawing: reach.drawing },
    );
  }
  if (reach.aboveHighlight !== null || reach.topLayer) {
    out.gates.push(
      gate(
        "info",
        "CAP-04",
        "captureBehindLayer",
        `${label}: the element sits in ${reach.topLayer ? "a modal dialog, popover or full-screen view, which paints above any page layer" : `a layer at z-index ${reach.aboveHighlight}, at or above the picker's highlight (2147483616; at the same z-index, whichever comes later in the page paints on top)`}, so Studio's highlight can be drawn behind it. The pick still works.`,
        base,
      ),
    );
  }
  if (
    context.screenTokens &&
    (context.identificationType === "CSS" ||
      context.identificationType === "XPATH")
  ) {
    // apty-dap element-identification.mapper.ts:22-49: neither keeps `screenToken`.
    out.gates.push(
      gate(
        "info",
        "CAP-05",
        "captureNoScreenToken",
        `${label}: identified by ${context.identificationType}, which keeps no screen token, so the application's screen-token function does not limit it to the screen it was picked on.`,
        { ...base, type: context.identificationType },
      ),
    );
  }
  return out;
}

/** CAP-01, CAP-02, CAP-06: the selector Studio would capture under the published DOM settings. */
function selectorFinding(
  label: string,
  base: Params,
  facts: CaptureFacts,
  replayGaps: string[],
): CaptureFinding {
  const out = empty();
  if (replayGaps.length > 0) {
    out.gates.push(
      gate(
        "info",
        "CAP-01",
        "captureReplayPartial",
        `${label}: the application's DOM settings hold ${replayGaps.join(", ")}, which the Agent cannot run, so the selector Studio would capture was not worked out.`,
        { ...base, fields: replayGaps.join(", ") },
      ),
    );
    return out;
  }
  if (facts.digitIdSkipped) {
    out.gates.push(
      gate(
        "info",
        "CAP-01",
        "captureDigitId",
        `${label}: the element's id is unique, but it has two or more digits in a row, which Studio skips as likely generated, so ${facts.positional ? "its selector relies on position" : "its selector uses other attributes"}. If the id stays the same after a reload, a Partial Selector condition on id makes Studio use it.`,
        base,
      ),
    );
  } else if (facts.positional) {
    out.gates.push(
      gate(
        "info",
        "CAP-01",
        "capturePositional",
        `${label}: no attribute makes the element unique under the application's published DOM settings, so the selector Studio captures relies on its position among its siblings, which changes when the page adds or reorders them.`,
        base,
      ),
    );
  } else if (facts.bareAttribute) {
    out.gates.push(
      gate(
        "info",
        "CAP-01",
        "captureBareAttribute",
        `${label}: the selector Studio captures checks only that an attribute is there, not its value, so it also matches any other element with that attribute once one shows.`,
        base,
      ),
    );
  } else {
    out.gates.push(
      gate(
        "pass",
        "CAP-01",
        "captureStable",
        `${label}: the selector Studio captures under the published DOM settings relies on no position.`,
        base,
      ),
    );
  }
  const removed = facts.ignoreRemoves;
  if (removed) {
    const params = { ...base, attribute: removed.attribute };
    if (removed.dynamic) {
      out.gates.push(
        gate(
          "info",
          "CAP-02",
          "captureIgnoreRemovesDynamic",
          `${label}: an Ignore Selector condition takes away ${removed.attribute}, whose value looks generated, so Studio captures a weaker selector; that is what the condition is for.`,
          params,
        ),
      );
    } else {
      const detail = `${label}: an Ignore Selector condition takes away ${removed.attribute}, which would make the element unique, so Studio captures a ${facts.positional ? "positional" : "longer"} selector instead.`;
      const evidence = [
        `${label}: ignore conditions remove ${removed.attribute}`,
      ];
      out.gates.push(
        gate(
          "unknown",
          "CAP-02",
          "captureIgnoreRemoves",
          detail,
          params,
          evidence,
        ),
      );
      out.candidates.push(
        cause(
          "CAP-02",
          params,
          detail,
          `If ${removed.attribute} stays the same after a reload, narrow the condition in Admin > Application > DOM Analysis so it leaves ${removed.attribute} alone (check whether its parts are joined by AND or OR), save, and pick the element again.`,
          evidence,
        ),
      );
      out.nexts.push("reloadAndRetest");
    }
  }
  if (facts.sameAsStored === false) {
    out.gates.push(
      gate(
        "info",
        "CAP-06",
        "captureDiffers",
        `${label}: the stored selector differs from the one Studio would capture now under the published DOM settings: it was picked under other settings or on another version of the page, or edited by hand.`,
        base,
      ),
    );
  } else if (facts.sameAsStored === true) {
    out.gates.push(
      gate(
        "pass",
        "CAP-06",
        "captureSame",
        `${label}: the stored selector is the one Studio would capture now.`,
        base,
      ),
    );
  }
  return out;
}

/** The CAP rows for one stored element, from the probe that ran with a capture ask. */
export function captureFinding(
  label: string,
  base: Params,
  probe: ElementProbe,
  depth: number,
  context: CaptureContext,
): CaptureFinding {
  const frame = chosenFrame(probe, depth);
  const facts = frame?.test.capture;
  if (!frame || !facts) {
    const matchedNowhere =
      probe.ok &&
      probe.frames.every((f) => !f.answered || (f.test?.matchCount ?? 0) === 0);
    if (matchedNowhere) return empty();
    return {
      ...empty(),
      gates: [
        gate(
          "unknown",
          "CAP-03",
          "captureNotRead",
          `${label}: what Studio's picker makes of the element could not be read in its frame.`,
          base,
        ),
      ],
    };
  }
  const reach = reachFinding(label, base, frame, facts, context);
  const selector = reach.halted
    ? empty()
    : selectorFinding(label, base, facts, context.replayGaps);
  return {
    gates: [...reach.gates, ...selector.gates],
    causes: reach.causes,
    candidates: [...reach.candidates, ...selector.candidates],
    nexts: [...reach.nexts, ...selector.nexts],
  };
}

/** CAP-07: the page side found nothing; what is left is Studio's own state. */
export function studioSideGate(): GateResult {
  return gate(
    "unknown",
    "CAP-07",
    "captureStudioSide",
    "Nothing on the page stops Studio from picking this element or makes its selector weak. What is left is Studio's own state (its form, a disconnect, a freeze), which the page cannot show.",
    {},
  );
}

/**
 * Whether to hand over to Studio's log: every element read for capture
 * has a steady selector, and no row anywhere has a cause, a candidate or
 * an open capture row.
 */
export function studioSideOnly(
  findings: readonly {
    gates: GateResult[];
    causes: Cause[];
    candidates?: Cause[];
  }[],
): boolean {
  const withCapture = findings.filter((f) =>
    f.gates.some((g) => g.id === "capture"),
  );
  return (
    withCapture.length > 0 &&
    findings.every(
      (f) => f.causes.length === 0 && (f.candidates ?? []).length === 0,
    ) &&
    withCapture.every(
      (f) =>
        f.gates.some((g) => g.reason === "captureStable") &&
        // A click on the element must pick it somewhere (R2-M8).
        f.gates.some((g) => g.reason === "capturePicks") &&
        // Covered or hidden, even as info for a step that skips the test (R2-m8).
        !f.gates.some(
          (g) =>
            g.reason === "captureCovered" || g.reason === "captureCssHidden",
        ) &&
        !f.gates.some((g) => g.id === "capture" && g.status === "unknown"),
    )
  );
}
