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

const CARD = "1496286045";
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
    CARD,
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
  return { ruleId, cardPageId: CARD, params, summary, fix, evidence };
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
  const broken = compileDomConfig(schema).issues.some(
    (issue) => issue.code === "ignore-rules-do-not-parse",
  );
  if (!broken) return undefined;
  const detail =
    "The application's Ignore Selector conditions do not compile: 5.x turns them into a function whose source does not parse, and reading it fails before every element lookup, so Studio's picks and the player's element lookups fail on this application.";
  const evidence = [
    `${APP_DATA}: domConfig.ignoreElementSelectionConditions does not compile`,
  ];
  return {
    gates: [
      gate("fail", "CAP-02", "ignoreRulesDoNotParse", detail, {}, evidence),
    ],
    causes: [
      cause(
        "CAP-02",
        {},
        detail,
        "In Admin > Application > DOM Analysis, fix or remove the Ignore Selector condition whose value is not a valid pattern (for example an unescaped bracket in a regex), publish, and reload.",
        evidence,
      ),
    ],
    candidates: [],
    nexts: [],
  };
}

const empty = (): CaptureFinding => ({
  gates: [],
  causes: [],
  candidates: [],
  nexts: [],
});

/** The frame whose answer is the element the player takes: on the stored frame path, with a match. */
function chosenFrame(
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

/** CAP-03: whether Studio's picker can reach the element; the first reason that stops it. */
function reachFinding(
  label: string,
  base: Params,
  frame: FrameProbe,
  facts: CaptureFacts,
  identificationType: string,
): CaptureFinding {
  const out = empty();
  const reach = facts.reach;
  const stop = (
    reason: GateReason,
    detail: string,
    fix: string,
    params: Params = base,
  ) => {
    const evidence = [`${label}: ${reason}`];
    out.gates.push(gate("fail", "CAP-03", reason, detail, params, evidence));
    out.causes.push(cause("CAP-03", params, detail, fix, evidence));
    return out;
  };
  if (frame.opaqueScheme) {
    return stop(
      "captureOpaqueFrame",
      `${label}: the element is in a ${frame.opaqueScheme}: frame. Studio's scripts run in no ${frame.opaqueScheme}: frame, so nothing inside it can be picked.`,
      "Attach the content to the frame element itself, or use a floating step.",
      { ...base, scheme: frame.opaqueScheme },
    );
  }
  if (reach.aptyUi) {
    return stop(
      "captureAptyUi",
      `${label}: the element is part of Apty's own UI, which Studio never picks.`,
      "Pick the application's element under Apty's UI, or close Apty's panel first.",
    );
  }
  if (reach.noInputField) {
    return stop(
      "captureNoInputField",
      `${label}: a validation's pick takes the input field at or above the click, and this element has none, so the pick selects nothing.`,
      "Pick the input, text area, select or editable field the validation checks.",
    );
  }
  if (reach.cssHidden) {
    return stop(
      "captureCssHidden",
      `${label}: the element is transparent or hidden by its style, so Studio shows it as Not visible and the player does not show content on it.`,
      "Pick the element while it shows, or pick the visible element that wraps it.",
    );
  }
  if (reach.hitPoints !== null && reach.hitPoints < 6) {
    return stop(
      "captureCovered",
      `${label}: only ${reach.hitPoints} of 9 points of the element reach it; clicks there land on ${reach.coveredBy ? `a <${reach.coveredBy}>` : "another element"}, so Studio picks that instead and shows the element as Not visible, and the player does not show content on it (both need 6 of 9).`,
      "Close or move what covers the element (a dialog, a sticky bar, a transparent overlay) and pick again; if it always covers it, pick the element on top.",
      { ...base, points: reach.hitPoints, cover: reach.coveredBy ?? "" },
    );
  }
  if (reach.disabled) {
    const detail = `${label}: the control is disabled, and a browser may send no click to a disabled control, so the pick can land on what is behind it.`;
    const evidence = [`${label}: disabled`];
    out.gates.push(
      gate("unknown", "CAP-03", "captureDisabled", detail, base, evidence),
    );
    out.candidates.push(
      cause(
        "CAP-03",
        base,
        detail,
        "Pick it while it is enabled, or pick its wrapper.",
        evidence,
      ),
    );
    return out;
  }
  if (reach.drawing) {
    out.gates.push(
      gate(
        "info",
        "CAP-03",
        "captureDrawing",
        `${label}: the element is a <${reach.drawing}> drawing. Studio picks it with no text or label, and a selector on a drawing's parts breaks when the icon changes; picking its clickable parent is steadier.`,
        { ...base, drawing: reach.drawing },
        [`${label}: ${reach.drawing}`],
      ),
    );
  } else {
    out.gates.push(
      gate(
        "pass",
        "CAP-03",
        "captureReachable",
        `${label}: a click reaches the element${reach.hitPoints === null ? " (not in view, so the 9-point test was not run)" : ""}; Studio can pick it.`,
        base,
      ),
    );
  }
  if (reach.aboveHighlight !== null || reach.topLayer) {
    out.gates.push(
      gate(
        "info",
        "CAP-04",
        "captureBehindLayer",
        `${label}: the element sits in ${reach.topLayer ? "a modal dialog, popover or full-screen view, which paints above any page layer" : `a layer at z-index ${reach.aboveHighlight}, above the picker's highlight (2147483616)`}, so Studio's highlight is drawn behind it. The pick still works.`,
        base,
      ),
    );
  }
  if (identificationType === "CSS" || identificationType === "XPATH") {
    // apty-dap element-identification.mapper.ts:22-50: neither keeps `screenToken`.
    out.gates.push(
      gate(
        "info",
        "CAP-05",
        "captureNoScreenToken",
        `${label}: identified by ${identificationType}, which keeps no screen token, so a screen-token function does not limit it to the screen it was picked on.`,
        { ...base, type: identificationType },
      ),
    );
  }
  return out;
}

/** CAP-01, CAP-02, CAP-06: the selector Studio would capture under the tenant's settings. */
function selectorFinding(
  label: string,
  base: Params,
  facts: CaptureFacts,
): CaptureFinding {
  const out = empty();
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
        `${label}: no attribute makes the element unique under this application's DOM settings, so the selector Studio captures relies on its position among its siblings, which changes when the page adds or reorders them.`,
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
        `${label}: the selector Studio captures relies on no position.`,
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
          `If ${removed.attribute} stays the same after a reload, narrow the condition in Admin > Application > DOM Analysis so it leaves ${removed.attribute} alone (check whether its parts are joined by AND or OR), publish, and pick the element again.`,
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
        `${label}: the stored selector differs from the one Studio would capture now with this application's DOM settings: it was picked under other settings or on another version of the page, or edited by hand.`,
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
  identificationType: string,
): CaptureFinding {
  const frame = chosenFrame(probe, depth);
  const facts = frame?.test.capture;
  if (!frame || !facts) {
    return {
      ...empty(),
      gates: [
        gate(
          "unknown",
          "CAP-03",
          "captureNotRead",
          `${label}: the player finds no element on this page, so what Studio's picker makes of it was not read; open the page where it shows.`,
          base,
        ),
      ],
    };
  }
  const reach = reachFinding(label, base, frame, facts, identificationType);
  const stopped = reach.causes.length > 0;
  const selector = stopped ? empty() : selectorFinding(label, base, facts);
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
