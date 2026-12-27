/**
 * Check pack for "Apty cannot find the element" and "the tooltip is on the
 * wrong element", from the RAG cards that the element and selector routing
 * page (JA 1496875202) points to. It reads the item's stored
 * element from its content file and runs the active selector in every frame
 * of the user's tab the way the 5.x player does: the shadow hosts first,
 * then the first rendered match, else the first match. Every rule is from
 * 5.x code at 4c406d5 or support cases, not runtime-verified, so a finding
 * is never more certain than "likely".
 *
 * The card shows counts, never the selector or the page's text. jQuery and
 * custom-script selectors are code and are not run. A CSS selector the
 * browser rejects is not run either: the player retries it with jQuery
 * (apty-dap `element-identification/src/select.ts` `selectCSS`, Appendix A20
 * of the Ask Dapty brief), so it is "not checked here", not broken.
 */

import {
  constantScreenToken,
  hasRedactionPlaceholder,
  VERIFIED_ON,
} from "@apty/agent-core";
import type {
  BrokenHostCause,
  DomConfigSchema,
  StoredElementTarget,
  StoredElementTest,
} from "@apty/dom-snapshot";
import { isValueDynamic } from "@apty/dom-snapshot";
import type { ElementProbe, FrameProbe } from "../element-probe.js";
import { type RegexRunner, regexRunner } from "../regex/runner.js";
import { PAGE_5X } from "./cards-5x.js";
import {
  ancestorAsk5x,
  ancestorMatch5x,
  type Condition5x,
  describeElement,
  ignoreConditions5x,
} from "./ignore-dom.js";
import { environmentUnpublished5x } from "./load-5x.js";
import {
  connectionProblem,
  FILE_PROBLEMS,
  fileOf,
  fileParams,
  labelOf,
  listKnown,
  localJsonOf,
  looks4x,
  makeGate,
  notThere,
  type Rec,
  records,
  resolveItems,
  short,
  text,
  texts,
  withNamedAs,
} from "./pack-kit.js";
import { rejectedFileCause } from "./schema-causes.js";
import {
  boundText,
  contentLanguages5x,
  languageBound,
  type SelectorFormat,
} from "./selector-language.js";
import { stepWaitText5x } from "./step-play-5x.js";
import {
  captureAsk,
  captureFinding,
  chosenFrame,
  ignoreRulesFinding,
  playerDomConfig5x,
  replayGapsOf,
  studioSideGate,
  studioSideOnly,
} from "./studio-capture.js";
import type { ToolElement } from "./tooltip-5x.js";
import {
  type Cause,
  type ClientEvidence,
  type ContentKind,
  type DiagnosisResult,
  type FileStatus,
  type GateId,
  type GateReason,
  type GateResult,
  type GateStatus,
  KINDS,
  type LoadedFile,
  type NextCheck,
  type NotChecked,
  type Params,
  type RuleId,
  type Verdict,
} from "./types.js";

const SELECTOR_CARD = PAGE_5X.selector;
const CARD_STEP = PAGE_5X.step;
const CARD_DUPLICATE = PAGE_5X.duplicateMatch;
const CARD_WRONG_ELEMENT = PAGE_5X.wrongElement;
const CARD_RELOAD = PAGE_5X.reload;
const CARD_SHADOW = PAGE_5X.shadow;
const CARD_IFRAME = PAGE_5X.frame;
const CARD_SCROLL = PAGE_5X.scroll;
const APP_DATA = "app-data.json";
const APP_LOCALES = "application-locales.json";

type ElementKind = Extract<
  ContentKind,
  "tooltip" | "launcher" | "validation" | "workflow"
>;

const ELEMENT_KINDS = new Set<ContentKind>([
  "tooltip",
  "launcher",
  "validation",
  "workflow",
]);

const isElementKind = (kind: ContentKind): kind is ElementKind =>
  ELEMENT_KINDS.has(kind);

/** The selector field each identification type reads (5.x files; the picker's per `docs/development/des-engine.md`). */
export const ACTIVE: Record<
  string,
  { field: string; language: "css" | "xpath" }
> = {
  ELEMENT_PICKER: { field: "pickedSelector", language: "css" },
  CSS: { field: "cssSelector", language: "css" },
  XPATH: { field: "xPath", language: "xpath" },
};

const SELECTOR_FIELDS = [
  "pickedSelector",
  "cssSelector",
  "xPath",
  "jquerySelector",
  "customScript",
];

export type Probe = (target: StoredElementTarget) => Promise<ElementProbe>;

export interface ElementQuery {
  kind: ContentKind;
  query?: string;
  /** The workflow step the message names, 1-based. */
  step?: number;
  /** The message is about Studio capturing the element: the CAP rows run too. */
  capture?: boolean;
}

/** With a capture question: the DOM config Studio captures under, or null when app-data.json was not read. */
type CaptureConfig = DomConfigSchema | null | undefined;

/** Where on the item an element sits: its own, a validation's disabled one, or a workflow step. */
interface Part {
  part: "own" | "disabled" | "step";
  n: number;
  element: unknown;
  /** A 5.x step's type: a FLOATING step shows on its own and has no element by design. */
  stepType?: string;
  /** The element's screen token as published, for the screen gate only (owner Q2). */
  screenToken?: unknown;
  /** A 5.x attached step set to show outside the viewport: the player skips its visibility test (R1-m9). */
  skipsHitTest?: true;
  /** A 5.x attached step's "Auto scroll to balloon" (`scrollToElement`), when the file says. */
  autoScroll?: boolean;
}

function where(part: Part): string {
  if (part.part === "own") return "Its element";
  if (part.part === "disabled") return `Disabled element ${part.n}`;
  return `Step ${part.n}`;
}

function gate(
  id: GateId,
  status: GateStatus,
  ruleId: RuleId,
  reason: GateReason,
  detail: string,
  params: Params = {},
  evidence: string[] = [],
  cardPageId = SELECTOR_CARD,
): GateResult {
  return makeGate(
    cardPageId,
    id,
    status,
    ruleId,
    reason,
    detail,
    params,
    evidence,
  );
}

/**
 * Names of the files the pack reads for a kind, with app-data.json for the
 * application's screen token function and the application's languages for
 * SEL-18; a workflow's steps come from its own file (`stepFileFor`).
 */
export function elementFilesFor(kind: ContentKind): string[] {
  return [KINDS[kind].file, APP_DATA, APP_LOCALES];
}

/**
 * The file that holds a workflow's steps, as the KB cards name it
 * (`workflow-ID.json`), when the Client has loaded it. Which id the name
 * carries is not verified, so either is accepted.
 */
export function stepFileFor(
  evidence: ClientEvidence,
  query: string | undefined,
): string | undefined {
  if (!query) return undefined;
  const items = records(fileOf(evidence, KINDS.workflow.file).json);
  const [item, ...others] = resolveItems(items, query);
  if (!item || others.length > 0) return undefined;
  const ids = [text(item.sourceId), text(item.id)].filter(
    (id): id is string => id !== undefined,
  );
  return evidence.observedNames.find((name) =>
    ids.some((id) => name === `workflow-${id}.json`),
  );
}

function stepRows(stepFile: unknown): Rec[] {
  const roots = Array.isArray(stepFile)
    ? records(stepFile)
    : records([stepFile]);
  // The player's step file is a list of steps (cdn-reader-api.ts:73-84);
  // a list of workflows that each hold `steps` is read too.
  return roots.some((r) => Array.isArray(r.steps))
    ? roots.flatMap((r) => records(r.steps))
    : roots;
}

/** A step's number is its `order`, whatever its place in the file (apty-dap @7136bd44 libs/client/workflow-engine/src/run/workflow-step.service.ts:137,150-153). */
export const stepNumber5x = (step: Rec, index: number) =>
  typeof step.order === "number" ? step.order : index + 1;

function partsOf(kind: ElementKind, item: Rec, stepFile?: unknown): Part[] {
  if (kind === "workflow") {
    return stepRows(stepFile).map((step, i) => ({
      part: "step",
      n: stepNumber5x(step, i),
      element: step.element,
      ...(typeof step.stepType === "string" ? { stepType: step.stepType } : {}),
      // flow-step.mapper.ts:172: disablePerformHit is showWhenOutsideViewPort.
      ...(step.showWhenOutsideViewPort === true
        ? { skipsHitTest: true as const }
        : {}),
      ...(typeof step.scrollToElement === "boolean"
        ? { autoScroll: step.scrollToElement }
        : {}),
    }));
  }
  const own: Part = { part: "own", n: 1, element: item.element };
  if (kind !== "validation") return [own];
  const disabled = records((item.disableElement as Rec | undefined)?.elements);
  return [
    own,
    ...disabled.map(
      (element, i): Part => ({ part: "disabled", n: i + 1, element }),
    ),
  ];
}

/** Values a selector holds (ids, classes, attribute values), to look for generated ones. */
function valuesIn(selector: string): string[] {
  const quoted = [...selector.matchAll(/(["'])(.*?)\1/g)].map(
    (m) => m[2] ?? "",
  );
  const unquoted = selector.replace(/(["']).*?\1/g, "");
  const named = [...unquoted.matchAll(/[#.]([\w-]+)/g)].map((m) => m[1] ?? "");
  return [...quoted, ...named].filter(Boolean);
}

interface Finding {
  gates: GateResult[];
  causes: Cause[];
  nexts: NextCheck[];
  /** Possible causes: shown as candidates when nothing else is found. */
  candidates?: Cause[];
}

function cause(
  ruleId: RuleId,
  cardPageId: string,
  params: Params,
  summary: string,
  fix: string,
  evidence: string[],
): Cause {
  return { ruleId, cardPageId, params, summary, fix, evidence };
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

/**
 * Pseudo-classes only jQuery knows (`:contains`, `:eq`, `:visible`...): the
 * browser rejects them, so the check cannot say how the player runs them.
 */
export const JQUERY_ONLY =
  /:(?:contains|eq|gt|lt|first|last|even|odd|visible|hidden|input|button|checkbox|radio|text|password|submit|reset|file|image|selected|header|animated|parent)(?![\w-])/;

const CLOSED_ROOT_FIX =
  "Selecting the element again in Studio does not help: Studio cannot pick inside a closed shadow root either. Ask the application's developers to attach that shadow root in open mode, or attach the content to an element outside it (the host itself), then publish.";

/**
 * A shadow host selector that opened no root. The player reads
 * `host.shadowRoot` hop by hop and, when one is missing or closed, searches
 * the whole document instead (apty-dap
 * `libs/client/element-identification/src/containers.ts:4-16`); it never
 * searches shadow roots on its own (`queryShadowDOMAsFallback: false`,
 * `libs/client/tool-items-schema/src/mappers/application.mapper.ts:51`).
 */
function hostFinding(
  label: string,
  base: Params,
  total: number,
  test: StoredElementTest,
  seen: {
    matches: number;
    shadowMatches: number;
    closedShadowMatches: number;
    counted: string;
  },
): Finding {
  const index = (test.brokenHostIndex ?? 0) + 1;
  const hostCause = test.brokenHostCause ?? "missing";
  const params = { ...base, index, total };
  const evidence = [
    seen.counted,
    `${label}: shadow host ${index} of ${total}: ${hostCause}`,
  ];
  if (
    hostCause === "missing" &&
    seen.matches === 0 &&
    seen.shadowMatches === 0 &&
    seen.closedShadowMatches > 0
  ) {
    const detail = `${label}: shadow host selector ${index} of ${total} matches nothing on this page, so the player searches the whole document instead and finds nothing. The selector matches ${seen.closedShadowMatches} element(s), all behind a closed shadow root, which the player cannot open.`;
    const closedParams = {
      ...params,
      count: seen.closedShadowMatches,
      variant: "behindClosed",
    };
    return {
      gates: [
        gate(
          "lookup",
          "fail",
          "SEL-15",
          "closedShadowScope",
          detail,
          closedParams,
          evidence,
          CARD_SHADOW,
        ),
      ],
      causes: [
        cause(
          "SEL-15",
          CARD_SHADOW,
          closedParams,
          detail,
          CLOSED_ROOT_FIX,
          evidence,
        ),
      ],
      nexts: [],
    };
  }
  const [ruleId, reason]: [RuleId, GateReason] =
    hostCause === "closed"
      ? ["SEL-15", "closedShadowRoot"]
      : hostCause === "missing"
        ? ["SEL-13", "brokenShadowHost"]
        : [
            "SEL-16",
            hostCause === "notUpgraded"
              ? "shadowHostNotUpgraded"
              : "shadowHostNoRoot",
          ];
  if (seen.matches > 0) {
    const detail = `${label}: shadow host ${index} of ${total} opens no shadow root (${HOST_CAUSE_TEXT[hostCause]}), so the player searched the whole document instead and found ${seen.matches} element(s) there, which are probably not the one picked inside the shadow root.`;
    const fallbackParams = { ...params, count: seen.matches };
    return {
      gates: [
        gate(
          "lookup",
          "unknown",
          ruleId,
          "shadowHostFallback",
          detail,
          fallbackParams,
          evidence,
          CARD_SHADOW,
        ),
      ],
      causes: [],
      nexts: ["openItems"],
    };
  }
  const failWith = (
    detail: string,
    fix: string,
    failParams: Params = params,
  ): Finding => ({
    gates: [
      gate(
        "lookup",
        "fail",
        ruleId,
        reason,
        detail,
        failParams,
        evidence,
        CARD_SHADOW,
      ),
    ],
    causes: [cause(ruleId, CARD_SHADOW, failParams, detail, fix, evidence)],
    nexts: [],
  });
  switch (hostCause) {
    case "closed":
      return failWith(
        `${label}: shadow host ${index} of ${total} is on the page, but its shadow root is closed. The player opens hosts through host.shadowRoot, which is null for a closed root, so it searches the document instead and can never reach the element${seen.closedShadowMatches > 0 ? ` (${seen.closedShadowMatches} match(es) sit behind that root)` : ""}.`,
        CLOSED_ROOT_FIX,
      );
    case "notUpgraded":
      return {
        gates: [
          gate(
            "lookup",
            "unknown",
            ruleId,
            reason,
            `${label}: shadow host ${index} of ${total} is on the page, but it is a custom element the page has not defined yet, so it has no shadow root yet and the player searches the document instead. Once the page's script defines it, its root is attached and the element can be found.`,
            params,
            evidence,
            CARD_SHADOW,
          ),
        ],
        causes: [],
        nexts: ["checkTiming"],
      };
    case "noRoot":
      return failWith(
        `${label}: shadow host selector ${index} of ${total} finds an element that has no shadow root, so the player searches the document instead and finds nothing. The selector now points at another element.`,
        "Select the element again in Studio so its shadow host chain is recorded again, then publish.",
      );
    default:
      return seen.shadowMatches > 0
        ? failWith(
            `${label}: shadow host selector ${index} of ${total} matches nothing on this page, so the player searches the whole document instead, never inside a shadow root, and finds nothing. The selector does match ${seen.shadowMatches} element(s) inside open shadow roots, so the host was probably renamed.`,
            "Select the element again in Studio so its shadow host chain is recorded again, then publish.",
            { ...params, count: seen.shadowMatches, variant: "renamed" },
          )
        : failWith(
            `${label}: shadow host selector ${index} of ${total} matches nothing on this page, so the player searches the whole document instead, never inside a shadow root, and finds nothing. The host may not be rendered yet, or it was renamed.`,
            "If the host shows only after a click or a load, check again once it shows; otherwise select the element again in Studio so its shadow host chain is recorded, then publish.",
          );
  }
}

const HOST_CAUSE_TEXT: Record<BrokenHostCause, string> = {
  missing: "its selector matches nothing",
  closed: "its root is closed",
  notUpgraded: "it is a custom element not defined yet",
  noRoot: "the element it finds has no shadow root",
};

/** What the probe found where the player looks: the top document, or the frame depth the frame path names. */
function lookupFinding(
  kind: ElementKind,
  part: Part,
  probe: ElementProbe,
  framePath: string[],
  shadowRoots: string[],
  stepNamed: boolean,
  language: StoredElementTarget["language"],
): Finding {
  const label = where(part);
  const base = { part: part.part, n: part.n };
  const step = kind === "workflow";
  if (!probe.ok) {
    const reason =
      probe.reason === "no-page" ? "noPageToProbe" : "framesUnreadable";
    return {
      gates: [
        gate(
          "lookup",
          "unknown",
          "SEL-07",
          reason,
          probe.reason === "no-page"
            ? "No web page is open in this tab, so the selector was not run."
            : "The tab's frames could not be listed, so the selector was not run.",
          base,
        ),
      ],
      causes: [],
      nexts: ["openItemPage"],
    };
  }

  const depth = framePath.length;
  // A frame its path does not lead to is not where the player looks; one
  // whose path cannot be read from inside it (a cross-origin parent) still counts.
  const onPath = (f: FrameProbe) =>
    f.depth === depth && f.test?.onFramePath !== false;
  const routed = probe.frames.filter((f) => onPath(f) && f.answered);
  const tests = routed.flatMap((f) => (f.test ? [f.test] : []));
  const elsewhere = probe.frames.filter(
    (f): f is FrameProbe & { test: NonNullable<FrameProbe["test"]> } =>
      !onPath(f) && f.answered && (f.test?.matchCount ?? 0) > 0,
  );
  const silent = probe.frames.filter((f) => !f.answered).length;
  const matches = sum(tests.map((t) => t.matchCount));
  const rendered = sum(tests.map((t) => t.renderedCount));
  const shadowMatches = sum(tests.map((t) => t.shadowMatches));
  const closedShadowMatches = sum(tests.map((t) => t.closedShadowMatches ?? 0));
  const brokenHost = tests.find((t) => t.brokenHostIndex !== null);
  const counted = `${label}: matches = ${matches}, rendered = ${rendered}, frame depth = ${depth}`;
  const fail = (
    ruleId: RuleId,
    reason: GateReason,
    detail: string,
    params: Params,
    card: string,
    fix: string,
    evidence: string[] = [counted],
  ): Finding => ({
    gates: [
      gate("lookup", "fail", ruleId, reason, detail, params, evidence, card),
    ],
    causes: [cause(ruleId, card, params, detail, fix, evidence)],
    nexts: [],
  });

  if (tests.some((t) => t.invalid) && language === "css") {
    return {
      gates: [
        gate(
          "lookup",
          "unknown",
          "SEL-03",
          "cssRejected",
          `${label}: the browser rejects the stored CSS selector; the player then retries it with jQuery, which the check does not run.`,
          base,
          [`${label}: the selector does not parse as CSS`],
        ),
      ],
      causes: [],
      nexts: ["runInConsole"],
    };
  }

  if (tests.some((t) => t.invalid)) {
    return fail(
      "SEL-04",
      "invalidSelector",
      `${label}: the stored XPath does not parse, so the lookup finds nothing.`,
      base,
      SELECTOR_CARD,
      "Select the element again in Studio, or correct the selector, then publish and reload.",
      [`${label}: the selector does not parse`],
    );
  }

  const notHere = (): Finding => ({
    gates: [
      gate(
        "lookup",
        "info",
        "SEL-07",
        "noMatchHere",
        `${label}: matches nothing on this page; if the step runs on another page, that is expected.`,
        base,
        [counted],
        CARD_STEP,
      ),
    ],
    causes: [],
    nexts: [],
  });

  if (
    brokenHost &&
    step &&
    !stepNamed &&
    (brokenHost.brokenHostCause ?? "missing") !== "closed" &&
    brokenHost.brokenHostCause !== "notUpgraded" &&
    matches + shadowMatches + closedShadowMatches === 0 &&
    elsewhere.length === 0 &&
    silent === 0
  ) {
    return notHere();
  }

  if (brokenHost) {
    return hostFinding(label, base, shadowRoots.length, brokenHost, {
      matches,
      shadowMatches,
      closedShadowMatches,
      counted,
    });
  }

  if (matches === 0) {
    if (shadowMatches > 0) {
      return fail(
        "SEL-06",
        "shadowScope",
        shadowRoots.length === 0
          ? `${label}: matches ${shadowMatches} element(s) inside a shadow root, but its shadowRootSelectors are empty, so a lookup in the document never reaches them.`
          : `${label}: matches ${shadowMatches} element(s) inside shadow roots, but not in the one its ${shadowRoots.length} shadow host selector(s) open, the only place the player looks.`,
        {
          ...base,
          count: shadowMatches,
          ...(shadowRoots.length > 0
            ? { total: shadowRoots.length, variant: "hostChain" }
            : {}),
        },
        CARD_SHADOW,
        shadowRoots.length === 0
          ? "Select the element again in Studio so the identification includes the shadow host chain, then publish."
          : "Select the element again in Studio so the shadow host chain it records leads to the root that holds the element, then publish.",
        [counted, `${label}: shadow-root matches = ${shadowMatches}`],
      );
    }
    if (closedShadowMatches > 0) {
      return fail(
        "SEL-15",
        "closedShadowScope",
        `${label}: matches ${closedShadowMatches} element(s), all behind a closed shadow root. The player opens shadow roots through host.shadowRoot, which is null for a closed root, so it can never reach them.`,
        { ...base, count: closedShadowMatches, variant: "behindClosed" },
        CARD_SHADOW,
        CLOSED_ROOT_FIX,
        [
          counted,
          `${label}: closed-shadow-root matches = ${closedShadowMatches}`,
        ],
      );
    }
    const first = elsewhere[0];
    if (first) {
      const found = sum(elsewhere.map((f) => f.test.matchCount));
      if (depth > 0 && first.depth === depth) {
        return fail(
          "SEL-12",
          "framePathOther",
          `${label}: matches nothing in the frame its frame path leads to, but ${found} element(s) in another frame at the same level.`,
          { ...base, variant: "otherFrame", count: found },
          CARD_SHADOW,
          "Select the element again in Studio inside the frame that holds it, so the frame path points at that frame; then publish.",
          [
            counted,
            `${label}: other-frame matches = ${found} (depth ${depth})`,
          ],
        );
      }
      return depth === 0
        ? fail(
            "SEL-05",
            "frameScope",
            `${label}: matches nothing in the page itself but ${found} element(s) inside a frame, and its frame path (iframesPath) is empty, as a hand-written selector's is.`,
            { ...base, count: found },
            CARD_IFRAME,
            "Delete the hand-written selector and select the element with Studio's picker while inside the frame, so the frame path is recorded; then publish.",
            [
              counted,
              `${label}: frame matches = ${found} (depth ${first.depth})`,
            ],
          )
        : fail(
            "SEL-12",
            "framePathDepth",
            `${label}: its frame path names ${depth} frame level(s), but the element matches at depth ${first.depth}.`,
            { ...base, depth, found: first.depth },
            CARD_SHADOW,
            "Select the element again in Studio inside the frame that holds it, so the frame path matches the live nesting; then publish.",
            [
              counted,
              `${label}: frame matches = ${found} (depth ${first.depth})`,
            ],
          );
    }
    if (silent > 0) {
      return {
        gates: [
          gate(
            "lookup",
            "unknown",
            "SEL-07",
            "framesSilent",
            `${label}: matches nothing in the frames that answered; ${silent} frame(s) did not answer (often a cross-origin frame), so it may be there.`,
            { ...base, silent },
            [counted],
            CARD_SHADOW,
          ),
        ],
        causes: [],
        nexts: ["openItems"],
      };
    }
    if (step && !stepNamed) return notHere();
    return fail(
      "SEL-07",
      "noMatch",
      `${label}: the stored selector matches nothing on this page.`,
      base,
      step ? CARD_STEP : SELECTOR_CARD,
      "Look in Elements for the element nearby: it may have been renamed or moved. Select it again in Studio, then publish and reload.",
    );
  }

  if (matches > 1) {
    const card =
      kind === "tooltip" || kind === "launcher"
        ? CARD_DUPLICATE
        : CARD_WRONG_ELEMENT;
    return fail(
      "SEL-08",
      "severalMatches",
      `${label}: the selector matches ${matches} elements (${rendered} rendered). Apty takes the first rendered one, which may not be yours.`,
      { ...base, count: matches, rendered },
      card,
      "Refine the selector in Studio so it matches only the intended element, then publish and reload.",
    );
  }

  const chosen = tests.find((t) => t.chosen)?.chosen;
  if (chosen && !chosen.rendered) {
    return fail(
      "SEL-09",
      "notRendered",
      `${label}: the selector matches one element, but it is not rendered (hidden by CSS or not displayed), so there is nothing to attach to.`,
      base,
      SELECTOR_CARD,
      "Find out why the element is hidden when the content should show: it may need a click, a tab or a scroll first.",
    );
  }
  if (chosen && !chosen.inViewport) {
    // use-attached-step.controller.ts:25-46: the player scrolls to it itself;
    // AttachedStep.tsx:102-109: a step shown outside the viewport needs no scroll.
    if (part.autoScroll || part.skipsHitTest) {
      return {
        gates: [
          gate(
            "lookup",
            "pass",
            "SEL-10",
            "outOfViewHandled",
            `${label}: the selector matches one rendered element outside the visible part of the page, and ${part.autoScroll ? "the player scrolls to it when the step starts (Auto scroll to balloon is on)" : "the step is set to show even then"}, so it needs no scroll of its own.`,
            base,
            [counted],
            CARD_SCROLL,
          ),
        ],
        causes: [],
        nexts: [],
      };
    }
    const off = part.autoScroll === false;
    return fail(
      "SEL-10",
      "outOfView",
      `${label}: the selector matches one rendered element, but it is outside the visible part of the page${off ? ", and the step does not scroll to it" : ""}.`,
      off ? { ...base, variant: "autoScrollOff" } : base,
      CARD_SCROLL,
      off
        ? "In Studio, open the step's settings, turn on Auto scroll to balloon and publish. A scripted scroll before the step is needed only if the page scrolls in a way the browser cannot."
        : "Scroll the element into view first.",
    );
  }
  return {
    gates: [
      gate(
        "lookup",
        "pass",
        "SEL-07",
        "oneMatch",
        `${label}: the selector matches exactly one rendered element in view.`,
        base,
        [counted],
        step ? CARD_STEP : SELECTOR_CARD,
      ),
    ],
    causes: [],
    nexts: [],
  };
}

/** Whether the application computes screen tokens, from app-data.json's DOM config. */
type ScreenTokens =
  | { read: true; computed: boolean; constant?: { token: string | null } }
  | {
      read: false;
      file: LoadedFile;
      problem: (typeof FILE_PROBLEMS)[keyof typeof FILE_PROBLEMS];
    };

function screenTokensOf(evidence: ClientEvidence): ScreenTokens {
  const file = fileOf(evidence, APP_DATA);
  if (file.status !== "ok") {
    return { read: false, file, problem: FILE_PROBLEMS[file.status] };
  }
  const config = (localJsonOf(file) as Rec | null | undefined)?.config as
    | Rec
    | undefined;
  const domConfig = config?.domConfig as Rec | undefined;
  const source = text(domConfig?.screenTokenFunction);
  const constant = source ? constantScreenToken(source) : undefined;
  return {
    read: true,
    computed: source !== undefined,
    ...(constant ? { constant } : {}),
  };
}

/**
 * The player's screen gate (`isOnCapturedScreen`): before any lookup, an
 * element that stored a screen token resolves to nothing unless the
 * application's token function, the tenant's own script, returns that token
 * for the screen on display. Only a picked element's token reaches the
 * player (a jQuery one too, but that is not run here). The token and the
 * function can name program codes, so only that they exist is reported.
 */
function screenFinding(part: Part, tokens: ScreenTokens): Finding | undefined {
  const element = part.element as Rec | null | undefined;
  const token = part.screenToken;
  if (
    element?.identificationType !== "ELEMENT_PICKER" ||
    typeof token !== "string" ||
    token === ""
  ) {
    return undefined;
  }
  const label = where(part);
  const base = { part: part.part, n: part.n };
  const stored = `${label}: screenToken set`;
  if (!tokens.read) {
    return {
      gates: [
        gate(
          "screen",
          "unknown",
          "SEL-14",
          "screenTokenUnchecked",
          `${label} carries a screen token that could not be checked: ${tokens.problem.text(tokens.file)}`,
          base,
          [stored, `${APP_DATA}: ${tokens.file.status}`],
        ),
      ],
      causes: [],
      nexts: [tokens.problem.nextCheck],
    };
  }
  if (!tokens.computed) {
    return {
      gates: [
        gate(
          "screen",
          "info",
          "SEL-14",
          "screenTokenIgnored",
          `${label} carries a screen token, but the application has no screen token function, so the player ignores the token.`,
          base,
          [stored, `${APP_DATA}: no domConfig.screenTokenFunction`],
        ),
      ],
      causes: [],
      nexts: [],
    };
  }
  if (tokens.constant && !hasRedactionPlaceholder(token)) {
    const constantStored = [
      stored,
      `${APP_DATA}: domConfig.screenTokenFunction is constant`,
    ];
    if (tokens.constant.token === token) {
      return {
        gates: [
          gate(
            "screen",
            "pass",
            "SEL-14",
            "screenTokenConstantMatch",
            `${label} carries a screen token, and the application's screen-token function gives that same token on every screen, so the screen does not stop it.`,
            base,
            constantStored,
          ),
        ],
        causes: [],
        nexts: [],
      };
    }
    const detail = `${label} carries a screen token, but the application's screen-token function gives another token on every screen, so the player never resolves it, even when the selector matches.`;
    return {
      gates: [
        gate(
          "screen",
          "fail",
          "SEL-14",
          "screenTokenConstantOther",
          detail,
          base,
          constantStored,
        ),
      ],
      causes: [
        cause(
          "SEL-14",
          SELECTOR_CARD,
          base,
          detail,
          "Recapture the element so it records this application's token, or fix the screen-token function in the application's DOM settings, and publish.",
          constantStored,
        ),
      ],
      nexts: [],
    };
  }
  return {
    gates: [
      gate(
        "screen",
        "unknown",
        "SEL-14",
        "screenGated",
        `${label} is screen-gated: the player resolves it only when the screen on display has the token it was captured with, which this check cannot compute. On any other screen Apty finds nothing, even when the selector matches.`,
        base,
        [stored, `${APP_DATA}: domConfig.screenTokenFunction set`],
      ),
    ],
    causes: [],
    nexts: [],
  };
}

/** The 5.x Ignore DOM events conditions to match on the target and the elements above it (ADM5-03). */
interface IgnoreAsk {
  conditions: readonly Condition5x[];
  runner: RegexRunner;
}

async function ignoreDomFinding(
  label: string,
  base: Params,
  probed: ElementProbe,
  depth: number,
  ignore: IgnoreAsk,
): Promise<Finding | undefined> {
  const test = chosenFrame(probed, depth)?.test;
  if (!test?.ancestors) return undefined;
  const found = await ancestorMatch5x(
    ignore.conditions,
    test.ancestors.map((a) => ({ ...a, keyed: true as const })),
    ignore.runner,
    test.ancestorsCut === true,
  );
  if (found.kind === "clear") {
    return {
      gates: [
        gate(
          "element",
          "pass",
          "ST5-ADM5-03",
          "ignoreDomClear",
          `${label}: no Ignore DOM events condition matches it or an element above it.`,
          base,
        ),
      ],
      causes: [],
      nexts: [],
    };
  }
  if (found.kind === "unchecked") {
    return {
      gates: [
        gate(
          "element",
          "unknown",
          "ST5-ADM5-03",
          "ignoreDomUnchecked",
          `${label}: whether these Ignore DOM events conditions match it or an element above it is not known: ${found.why === "read" ? "a value or the list of attributes was too long to read in full, or the page is nested deeper than the Agent reads" : "the regex worker did not run their regular expressions"}.`,
          base,
          found.conditions.slice(0, 8),
        ),
      ],
      causes: [],
      nexts: [],
    };
  }
  const element = describeElement(found.element);
  const pageWide = found.element.tag === "body" || found.element.tag === "html";
  const place =
    found.depth === 0 ? "it" : `${element}, ${found.depth} level(s) above it`;
  const detail = pageWide
    ? `${label}: the Ignore DOM events condition ${found.condition} matches ${element}, which is above every element, so the 5.x player ignores almost every change on the page (the Ignore DOM events row under Steps says what still counts).`
    : found.depth === 0
      ? `${label}: the Ignore DOM events condition ${found.condition} matches it. The 5.x player ignores every change to it or inside it, and the end of an animation there, so after such a change it looks for the element again only after a change elsewhere on the page, a scroll or a resize. Adding the element is a change to the element above it, which this condition does not hide.`
      : `${label}: the Ignore DOM events condition ${found.condition} matches ${place}. The 5.x player ignores every change inside that element, and the end of an animation there, so when the element appears or changes there the player looks for it again only after a change elsewhere on the page, a scroll or a resize.`;
  const params = { ...base, element, condition: found.condition };
  const evidence = [
    `app-data.json: config.domConfig.ignoreDomChangeConditions has ${found.condition}`,
    `${label}: ${found.depth === 0 ? "the element itself" : `${found.depth} level(s) up`} is ${element}`,
  ];
  return {
    gates: [
      gate(
        "element",
        "unknown",
        "ST5-ADM5-03",
        "ignoreDomAncestor",
        detail,
        params,
        evidence,
      ),
    ],
    causes: [],
    candidates: [
      cause(
        "ST5-ADM5-03",
        SELECTOR_CARD,
        params,
        detail,
        `In Admin, Application settings → Configuration → DOM analysis → Ignore DOM events, narrow ${found.condition} so it does not match ${element}. Saving republishes app-data.json.`,
        evidence,
      ),
    ],
    nexts: [],
  };
}

async function partFinding(
  kind: ElementKind,
  part: Part,
  probe: Probe,
  stepNamed: boolean,
  tokens: ScreenTokens,
  capture: CaptureConfig,
  ignore?: IgnoreAsk,
): Promise<Finding> {
  const found = await selectorFinding(
    kind,
    part,
    probe,
    stepNamed,
    capture,
    ignore,
  );
  const screen = screenFinding(part, tokens);
  if (!screen) return found;
  return {
    gates: [...found.gates, ...screen.gates],
    causes: [...found.causes, ...screen.causes],
    nexts: [...found.nexts, ...screen.nexts],
    ...(found.candidates ? { candidates: found.candidates } : {}),
  };
}

async function selectorFinding(
  kind: ElementKind,
  part: Part,
  probe: Probe,
  stepNamed: boolean,
  capture: CaptureConfig,
  ignore?: IgnoreAsk,
): Promise<Finding> {
  const label = where(part);
  const base = { part: part.part, n: part.n };
  const element = part.element as Rec | null | undefined;
  if (part.stepType && part.stepType !== "ATTACHED") {
    // apty-dap workflow-step.schema.ts:151-165: a FLOATING step has no element.
    return {
      gates: [
        gate(
          "element",
          "info",
          "SEL-01",
          "floatingStep",
          `${label} is a floating step: it shows on its own with no element, so there is nothing to find.`,
          base,
          [`${label}: stepType = ${part.stepType}`],
        ),
      ],
      causes: [],
      nexts: [],
    };
  }
  if (!element || typeof element !== "object") {
    return {
      gates: [
        gate(
          "element",
          "unknown",
          "SEL-01",
          "noElement",
          `${label} has no element in the file; this is probably a publish defect (not verified).`,
          base,
          [`${label}: element = null`],
        ),
      ],
      causes: [],
      nexts: ["sendSupport"],
    };
  }
  const type = text(element.identificationType) ?? "(none)";
  const active = ACTIVE[type];
  if (!active) {
    return {
      gates: [
        gate(
          "element",
          "unknown",
          "SEL-03",
          "codeSelector",
          `${label} is identified by ${type}, which is code the check does not run.`,
          { ...base, type },
          [`${label}: identificationType = ${type}`],
        ),
      ],
      causes: [],
      nexts: ["runInConsole"],
    };
  }
  const selector = text(element[active.field]);
  if (!selector) {
    const filled = SELECTOR_FIELDS.filter(
      (f) => f !== active.field && text(element[f]),
    );
    const detail = `${label} is identified by ${type}, but its ${active.field} is empty${filled.length ? `; the filled ${filled.join(", ")} ${filled.length > 1 ? "are" : "is"} ignored` : ""}.`;
    const evidence = [
      `${label}: identificationType = ${type}, ${active.field} empty`,
    ];
    const params = { ...base, type, field: active.field };
    return {
      gates: [
        gate(
          "element",
          "fail",
          "SEL-02",
          "activeFieldEmpty",
          detail,
          params,
          evidence,
        ),
      ],
      causes: [
        cause(
          "SEL-02",
          SELECTOR_CARD,
          params,
          detail,
          "In Studio, select the element again, or fill the selector of the active identification type, then publish.",
          evidence,
        ),
      ],
      nexts: [],
    };
  }

  if (active.language === "css" && JQUERY_ONLY.test(selector)) {
    return {
      gates: [
        gate(
          "element",
          "unknown",
          "SEL-03",
          "jquerySyntax",
          `${label}: the selector uses jQuery syntax, which the browser rejects; the player then retries it with jQuery, which the check does not run.`,
          { ...base, type },
          [`${label}: identificationType = ${type}, jQuery syntax`],
        ),
      ],
      causes: [],
      nexts: ["runInConsole"],
    };
  }

  const framePath = texts(element.iframesPath);
  const shadowRoots = texts(element.shadowRootSelectors);
  const probed = await probe({
    language: active.language,
    selector,
    shadowRoots,
    ...(framePath.length > 0 ? { framePath } : {}),
    ...(ignore ? { ancestors: ancestorAsk5x(ignore.conditions) } : {}),
    ...(capture
      ? {
          capture: captureAsk(
            capture,
            element,
            kind === "validation" && part.part === "own",
          ),
        }
      : {}),
  });
  const ignoreRows = ignore
    ? await ignoreDomFinding(label, base, probed, framePath.length, ignore)
    : undefined;
  const withCapture = (found: Finding): Finding => {
    const finding = ignoreRows
      ? {
          gates: [...found.gates, ...ignoreRows.gates],
          causes: found.causes,
          candidates: [
            ...(found.candidates ?? []),
            ...(ignoreRows.candidates ?? []),
          ],
          nexts: found.nexts,
        }
      : found;
    if (capture === undefined) return finding;
    const rows = capture
      ? captureFinding(label, base, probed, framePath.length, {
          identificationType: type,
          screenTokens: capture.screenTokenFunction !== null,
          replayGaps: replayGapsOf(capture),
          ...(part.skipsHitTest ? { skipsHitTest: true } : {}),
        })
      : {
          gates: [
            gate(
              "capture",
              "unknown",
              "CAP-03",
              "captureNoConfig",
              `${label}: ${APP_DATA} was not read, so the DOM settings Studio captures under are not known and what its picker makes of the element was not read.`,
              base,
            ),
          ],
          causes: [],
          candidates: [],
          nexts: [],
        };
    return {
      gates: [...finding.gates, ...rows.gates],
      causes: [...finding.causes, ...rows.causes],
      candidates: [...(finding.candidates ?? []), ...rows.candidates],
      nexts: [...finding.nexts, ...rows.nexts],
    };
  };
  const found = lookupFinding(
    kind,
    part,
    probed,
    framePath,
    shadowRoots,
    stepNamed,
    active.language,
  );
  const generated = valuesIn(selector).filter(isValueDynamic).length;
  const noMatch = found.gates.some(
    (g) => g.reason === "noMatch" || g.reason === "noMatchHere",
  );
  const elementGate = gate(
    "element",
    "info",
    "SEL-00",
    "elementRead",
    `${label} is identified by ${type}; frame path ${framePath.length} level(s), shadow hosts ${shadowRoots.length}.`,
    { ...base, type, frames: framePath.length, hosts: shadowRoots.length },
    [`${label}: identificationType = ${type}`],
  );
  if (generated === 0)
    return withCapture({ ...found, gates: [elementGate, ...found.gates] });

  const detail = `${label}: the selector holds ${generated} generated-looking value(s) (3 or more digits in a row, or mostly digits), which often change after a reload.`;
  const params = { ...base, count: generated };
  const evidence = [
    `${label}: ${generated} generated-looking value(s) in the selector`,
  ];
  if (noMatch && found.causes.length > 0) {
    return withCapture({
      gates: [
        elementGate,
        ...found.gates,
        gate(
          "selector-values",
          "fail",
          "SEL-11",
          "dynamicValue",
          detail,
          params,
          evidence,
          CARD_RELOAD,
        ),
      ],
      causes: [
        cause(
          "SEL-11",
          CARD_RELOAD,
          params,
          detail,
          "In Admin > Application > DOM Analysis, add an ignore rule for the attribute that changes, select the element again in Studio and publish.",
          evidence,
        ),
        ...found.causes,
      ],
      nexts: found.nexts,
    });
  }
  return withCapture({
    gates: [
      elementGate,
      ...found.gates,
      gate(
        "selector-values",
        "unknown",
        "SEL-11",
        "dynamicValue",
        detail,
        params,
        evidence,
        CARD_RELOAD,
      ),
    ],
    causes: found.causes,
    nexts: [...found.nexts, "reloadAndRetest"],
  });
}

function finish(
  q: ElementQuery,
  evidence: ClientEvidence,
  gates: GateResult[],
  verdict: Verdict,
  extra: { name?: string; matched?: string[]; notChecked?: NotChecked[] } = {},
): DiagnosisResult {
  return {
    packId: "element-not-found",
    cardPageId: SELECTOR_CARD,
    verifiedOn: VERIFIED_ON.element,
    subject: {
      kind: q.kind,
      ...(q.query ? { query: q.query } : {}),
      ...(extra.name ? { name: extra.name } : {}),
      matched: extra.matched ?? [],
    },
    gates,
    verdict,
    confidence:
      verdict.status === "no_data" || verdict.status === "out_of_scope"
        ? "unknown"
        : "likely",
    files: Object.values(evidence.files).map((f) => ({
      name: f.name,
      status: f.status,
      ...(f.httpStatus !== undefined ? { httpStatus: f.httpStatus } : {}),
    })),
    notChecked: extra.notChecked ?? [],
  };
}

function stopAt(
  q: ElementQuery,
  evidence: ClientEvidence,
  data: GateResult,
  status: Verdict["status"],
  nextCheck: NextCheck,
  gates: GateResult[] = [],
  extra: Parameters<typeof finish>[4] = {},
): DiagnosisResult {
  return finish(
    q,
    evidence,
    [...gates, data],
    { status, headline: data.detail, causes: [], nextCheck },
    extra,
  );
}

/** Runs the pack: the item's stored elements from its file, each run in the tab's frames through `probe`. */
export async function diagnoseElementNotFound(
  evidence: ClientEvidence,
  q: ElementQuery,
  probe: Probe,
  runner?: RegexRunner,
): Promise<DiagnosisResult> {
  return withNamedAs(
    await checkElementNotFound(evidence, q, probe, runner),
    q.query,
  );
}

async function checkElementNotFound(
  evidence: ClientEvidence,
  q: ElementQuery,
  probe: Probe,
  runner?: RegexRunner,
): Promise<DiagnosisResult> {
  if (!evidence.connection.ok) {
    const { message, failure } = evidence.connection;
    return stopAt(
      q,
      evidence,
      gate(
        "data",
        "fail",
        "SEL-00",
        connectionProblem({ failure, message }).reason,
        connectionProblem({ failure, message }).detail,
        { message, failure },
      ),
      "no_data",
      connectionProblem({ failure, message }).next,
    );
  }
  if (looks4x(evidence)) {
    return stopAt(
      q,
      evidence,
      gate(
        "version",
        "fail",
        "SEL-00",
        "version4x",
        "This tenant uses 4.x content files (flow.json, segments.json). The selector check has no 4.x version; on the page, the case's 4.x Element rows check the element.",
      ),
      "out_of_scope",
      "caseOnPage4x",
    );
  }
  if (!isElementKind(q.kind)) {
    return stopAt(
      q,
      evidence,
      gate(
        "element",
        "info",
        "SEL-00",
        "kindHasNoElement",
        `A ${KINDS[q.kind].label} is not attached to an element, so there is no selector to check.`,
        { kind: q.kind },
      ),
      "out_of_scope",
      "nameItem",
    );
  }
  const kind = q.kind;
  const spec = KINDS[kind];
  const kindFile = fileOf(evidence, spec.file);
  const environment = notThere(kindFile)
    ? environmentUnpublished5x(evidence)
    : undefined;
  // An empty list, or none, is what this environment publishes: the item is not published here.
  if (environment || !listKnown(kindFile)) {
    const problem = FILE_PROBLEMS[kindFile.status as Exclude<FileStatus, "ok">];
    const data = gate(
      "data",
      "fail",
      "SEL-00",
      problem.reason,
      problem.text(kindFile),
      fileParams(kindFile),
    );
    if (environment) {
      return finish(q, evidence, [data, environment.gate], {
        status: "cause_found",
        headline: environment.cause.summary,
        causes: [environment.cause],
        nextCheck: "checkEnvironmentId",
      });
    }
    return stopAt(q, evidence, data, "no_data", problem.nextCheck);
  }
  const whole = rejectedFileCause(kindFile, CARD_STEP);
  if (whole) {
    return finish(
      q,
      evidence,
      [
        gate(
          "schema",
          "fail",
          "SCH-02",
          "fileRejected",
          whole.summary,
          whole.params,
          whole.evidence,
        ),
      ],
      { status: "cause_found", headline: whole.summary, causes: [whole] },
    );
  }
  const items = records(kindFile.json);
  const read = gate(
    "data",
    "pass",
    "SEL-00",
    "filesRead",
    `${spec.file} read (${items.length} entries).`,
    { file: spec.file, count: items.length },
    [`${spec.file}: ok`],
  );
  if (!q.query) {
    return stopAt(
      q,
      evidence,
      gate(
        "published",
        "unknown",
        "SEL-00",
        "itemNotNamed",
        `Name the ${spec.label} whose element is not found.`,
        { kind },
      ),
      "candidates",
      "nameItem",
      [read],
    );
  }
  const matches = resolveItems(items, q.query);
  const item = matches[0];
  if (!item) {
    return stopAt(
      q,
      evidence,
      gate(
        "published",
        "fail",
        "SEL-00",
        "notPublished",
        `No ${spec.label} named "${q.query}" is in ${spec.file}, so it is not published to this environment and the selector is not the cause.`,
        { query: q.query, file: spec.file },
      ),
      "no_data",
      "whichOne",
      [read],
    );
  }
  if (matches.length > 1) {
    const names = matches.map(
      (m) => `${labelOf(m)} (${short(text(m.sourceId) ?? "")})`,
    );
    return stopAt(
      q,
      evidence,
      gate(
        "published",
        "unknown",
        "SEL-00",
        "severalMatch",
        `${matches.length} ${spec.label}s match "${q.query}".`,
        { count: matches.length, name: q.query },
        names,
      ),
      "candidates",
      "whichOne",
      [read],
      { matched: names },
    );
  }

  const name = labelOf(item);
  const gates: GateResult[] = [read];
  let stepFile: unknown;
  let localStepFile: unknown;
  if (kind === "workflow") {
    const fileName = stepFileFor(evidence, q.query);
    const file = fileName ? fileOf(evidence, fileName) : undefined;
    if (!file || file.status !== "ok") {
      return stopAt(
        q,
        evidence,
        gate(
          "element",
          "unknown",
          "SEL-00",
          "stepFileMissing",
          `The steps of "${name}" are in its own file (workflow-ID.json), which the Apty Client has not loaded${file ? ` (${file.status})` : ""}.`,
          { name, ...(file ? { status: file.status } : {}) },
        ),
        "candidates",
        "playWorkflow",
        gates,
        { name },
      );
    }
    const rejected = rejectedFileCause(file, CARD_STEP);
    if (rejected) {
      return finish(
        q,
        evidence,
        [
          ...gates,
          gate(
            "schema",
            "fail",
            "SCH-02",
            "fileRejected",
            rejected.summary,
            rejected.params,
            rejected.evidence,
          ),
        ],
        {
          status: "cause_found",
          headline: rejected.summary,
          causes: [rejected],
        },
        { name },
      );
    }
    stepFile = file.json;
    localStepFile = localJsonOf(file);
    gates.push(
      gate(
        "data",
        "pass",
        "SEL-00",
        "filesRead",
        `${file.name} read.`,
        { file: file.name, count: 1 },
        [`${file.name}: ok`],
      ),
    );
  }

  const localItem = records(localJsonOf(kindFile))[items.indexOf(item)];
  const localParts = partsOf(kind, localItem ?? item, localStepFile);
  const parts = partsOf(kind, item, stepFile).map((part, i) => ({
    ...part,
    screenToken: (localParts[i]?.element as Rec | null | undefined)
      ?.screenToken,
  }));
  const chosen = q.step ? parts.filter((p) => p.n === q.step) : parts;
  if (chosen.length === 0) {
    return stopAt(
      q,
      evidence,
      gate(
        "element",
        "fail",
        "SEL-00",
        "stepNotFound",
        `"${name}" has ${parts.length} step(s) in its file, so there is no step ${q.step}.`,
        { name, count: parts.length, step: q.step ?? 0 },
      ),
      "no_data",
      "whichOne",
      gates,
      { name },
    );
  }

  const tokens = screenTokensOf(evidence);
  const languages = contentLanguages5x(
    item,
    fileOf(evidence, APP_LOCALES).status === "ok"
      ? fileOf(evidence, APP_LOCALES).json
      : undefined,
  );
  const domConfig = playerDomConfig5x(evidence);
  const ignoreRules = ignoreRulesFinding(domConfig);
  // With Ignore Selector conditions that do not compile, Studio's pick throws before it captures anything: CAP-02 is the whole answer.
  const capture: CaptureConfig =
    q.capture && !ignoreRules ? (domConfig ?? null) : undefined;
  const conditions = ignoreConditions5x(evidence);
  const ignore: IgnoreAsk | undefined =
    conditions.length > 0
      ? { conditions, runner: runner ?? regexRunner() }
      : undefined;
  const findings: Finding[] = [];
  for (const part of chosen) {
    const found = await partFinding(
      kind,
      part,
      probe,
      q.step !== undefined,
      tokens,
      capture,
      ignore,
    );
    const language = languageFinding(part, languages, found);
    findings.push(
      language
        ? {
            gates: [...found.gates, ...language.gates],
            causes: found.causes,
            candidates: [
              ...(found.candidates ?? []),
              ...(language.candidates ?? []),
            ],
            nexts: found.nexts,
          }
        : found,
    );
  }
  const inShadow = chosen.filter(
    (part, i) =>
      texts((part.element as Rec | null | undefined)?.shadowRootSelectors)
        .length > 0 &&
      findings[i]?.gates.some((g) => g.id === "lookup") &&
      !findings[i]?.gates.some((g) => g.ruleId === "SEL-15"),
  ).length;
  const support = shadowSupportFinding(evidence, inShadow, kind);
  if (support) findings.push(support);
  if (ignoreRules) findings.push(ignoreRules);
  if (capture && studioSideOnly(findings)) {
    findings.push({
      gates: [studioSideGate()],
      causes: [],
      nexts: ["studioLog"],
    });
  }
  gates.push(...findings.flatMap((f) => f.gates));
  const causes = findings.flatMap((f) => f.causes);
  const candidates = findings.flatMap((f) => f.candidates ?? []);
  const nexts = findings.flatMap((f) => f.nexts);
  const openGates = gates.filter((g) => g.status === "unknown");
  const open = openGates.length > 0;
  const screenOpen = openGates.some((g) => g.id === "screen");
  const probedPage = gates.some(
    (g) =>
      g.id === "lookup" &&
      g.reason !== "noPageToProbe" &&
      g.reason !== "framesUnreadable",
  );
  const elsewhere = gates.filter((g) => g.reason === "noMatchHere").length;
  const several = chosen.length > 1;
  const foundOne = `The stored selector${several ? "s" : ""} of "${name}" find${several ? "" : "s"} exactly one rendered element on this page`;
  const decided: Verdict =
    causes.length === 0 && elsewhere > 0
      ? {
          status: "candidates",
          headline: `${elsewhere} of ${chosen.length} steps of "${name}" match nothing on this page. Name the step that fails, on the page where it fails.`,
          causes: [],
          nextCheck: "nameStep",
        }
      : causes.length > 0
        ? {
            status: "cause_found",
            headline: causes[0]?.summary ?? "",
            causes,
            ...(open ? { nextCheck: "openItems" as const } : {}),
          }
        : open
          ? {
              status: "candidates",
              headline:
                candidates[0]?.summary ??
                (openGates.every((g) => g.id === "screen")
                  ? `${foundOne}, but whether Apty uses ${several ? "them" : "it"} on the screen on display depends on a screen token this check cannot compare; see the open checks.`
                  : `Nothing in the stored element${several ? "s" : ""} of "${name}" decides it; see the open checks.`),
              causes: candidates,
              nextCheck: nexts[0] ?? "openItems",
            }
          : {
              status: "no_cause_in_data",
              headline: `${foundOne}.`,
              causes: [],
              nextCheck: "checkTiming",
            };
  // Only a workflow step is looked for against a clock (`ipc.service.ts:343-394`).
  const verdict: Verdict =
    kind === "workflow" && decided.nextCheck === "checkTiming"
      ? {
          ...decided,
          nextCheck: "checkStepTiming",
          stepWait: stepWaitText5x(
            evidence,
            stepRows(stepFile).find((s, i) => stepNumber5x(s, i) === q.step) ??
              {},
          ),
        }
      : decided;
  return finish(q, evidence, gates, verdict, {
    name,
    matched: [name],
    notChecked: [
      "element-timing",
      ...(probedPage ? [] : (["closed-shadow-roots"] as const)),
      ...(screenOpen ? (["screen-token"] as const) : []),
    ],
  });
}

/**
 * SEL-17: with `enableShadowDOMSupport` off the player watches no change
 * inside a shadow root (apty-dap `libs/client/utilities/src/dom/dom-change.service.ts:129-152`;
 * `?? false`, `libs/client/tool-items-schema/src/mappers/application.mapper.ts:46`),
 * so an element there that renders late or is re-rendered is seen only after
 * a change elsewhere on the page, or, for an attached workflow step, on its
 * 1 s retry until its wait time (the only `retryOperation` of the content
 * script, `libs/client/tool-items-content-script/src/main/messaging/ipc.service.ts:343-394`).
 * app-data.json
 * carries the merged value (`application-app-data-publisher.service.ts:38`).
 */
function shadowSupportFinding(
  evidence: ClientEvidence,
  inShadow: number,
  kind: ElementKind,
): Finding | undefined {
  if (inShadow === 0) return undefined;
  const file = fileOf(evidence, APP_DATA);
  if (file.status !== "ok") return undefined;
  const config = (localJsonOf(file) as Rec | null | undefined)?.config as
    | Rec
    | undefined;
  const domConfig = config?.domConfig as Rec | undefined;
  const params = { count: inShadow };
  const evidenceLines = [
    `app-data.json: domConfig.enableShadowDOMSupport = ${String(domConfig?.enableShadowDOMSupport ?? null)}`,
  ];
  if (domConfig?.enableShadowDOMSupport === true) {
    return {
      gates: [
        gate(
          "shadow-dom",
          "pass",
          "SEL-17",
          "shadowChangesWatched",
          `${inShadow} element(s) sit inside shadow roots, and shadow DOM support is on, so the player sees changes inside them.`,
          params,
          evidenceLines,
          CARD_SHADOW,
        ),
      ],
      causes: [],
      nexts: [],
    };
  }
  const step = kind === "workflow";
  const detail = `${inShadow} element(s) sit inside shadow roots, but the application's shadow DOM support is off, so the player does not see changes inside shadow roots. An element there that renders late or is re-rendered is picked up only ${step ? "on a step's 1 s retry, until its wait time, or " : ""}after a change elsewhere on the page, so content can stay missing until a refresh.`;
  const candidateParams = step ? { ...params, variant: "workflow" } : params;
  return {
    gates: [
      gate(
        "shadow-dom",
        "unknown",
        "SEL-17",
        "shadowChangesUnwatched",
        detail,
        params,
        evidenceLines,
        CARD_SHADOW,
      ),
    ],
    causes: [],
    candidates: [
      cause(
        "SEL-17",
        CARD_SHADOW,
        candidateParams,
        detail,
        "If the content shows only after a refresh, turn on Enable shadow DOM support in Admin > Application > DOM Analysis, publish and reload.",
        evidenceLines,
      ),
    ],
    nexts: ["checkTiming"],
  };
}

/** The lookups that found the element on this page: the selector works in the page's language. */
const MATCHED: ReadonlySet<string> = new Set([
  "oneMatch",
  "severalMatches",
  "notRendered",
  "outOfView",
  "outOfViewHandled",
]);

/** The selector the player runs for an element, in its own syntax; a custom script is code and is left out. */
function playedSelector(
  element: Rec | null | undefined,
): { selector: string; format: SelectorFormat } | undefined {
  if (!element || typeof element !== "object") return undefined;
  const type = text(element.identificationType);
  if (type === "JQUERY_SELECTION") {
    const selector = text(element.jquerySelector);
    return selector ? { selector, format: "jquery" } : undefined;
  }
  const active = type ? ACTIVE[type] : undefined;
  const selector = active ? text(element[active.field]) : undefined;
  return active && selector ? { selector, format: active.language } : undefined;
}

/**
 * SEL-18: a selector that reads the element's text or a localized attribute
 * stops matching when the page is shown in another of the content's
 * languages (see `selector-language.ts`). A selector that matches here is
 * only a risk; one that matched nothing, or was not run, is a candidate.
 */
function languageFinding(
  part: Part,
  languages: readonly string[],
  found: Finding,
): Finding | undefined {
  if (languages.length < 2) return undefined;
  const played = playedSelector(part.element as Rec | null | undefined);
  const bound = played ? languageBound(played.selector, played.format) : [];
  if (bound.length === 0) return undefined;
  const label = where(part);
  const what = boundText(bound);
  const matched = found.gates.some((g) => MATCHED.has(g.reason));
  const params = {
    part: part.part,
    n: part.n,
    what,
    count: languages.length,
  };
  const evidence = [
    `${label}: the selector reads ${what}; content languages ${languages.join(", ")}`,
  ];
  const detail = `${label}: the selector reads ${what}, which changes with the page's language, and this content has ${languages.length} languages (${languages.join(", ")}). ${matched ? "It matches on this page, but on a page in another language" : "On a page in another language than the one it was selected in"} the same selector can match nothing.`;
  const row = gate(
    "selector-values",
    matched ? "info" : "unknown",
    "SEL-18",
    "languageBound",
    detail,
    params,
    evidence,
  );
  if (matched) return { gates: [row], causes: [], nexts: [] };
  return {
    gates: [row],
    causes: [],
    candidates: [
      cause(
        "SEL-18",
        SELECTOR_CARD,
        params,
        detail,
        `If it fails only for users of another language, select the element again in Studio with a selector that does not use ${what} (an ID or another stable attribute), then publish.`,
        evidence,
      ),
    ],
    nexts: [],
  };
}

const ABSENT: ReadonlySet<string> = new Set([
  "noMatch",
  "frameScope",
  "framePathOther",
  "framePathDepth",
  "shadowScope",
  "brokenShadowHost",
  "closedShadowRoot",
  "closedShadowScope",
  "shadowHostNoRoot",
  "invalidSelector",
]);
const HIDDEN: ReadonlySet<string> = new Set(["notRendered", "outOfView"]);

/**
 * What the lookup found of a tooltip's, launcher's or validation's own
 * element, as the tool groups read it (T5-04, L5-05, V5-03): absent where
 * the player looks, matched but not rendered or out of view, or shown.
 * Undefined when the probe could not tell.
 */
export function toolElementOf(
  result: DiagnosisResult,
): { element: ToolElement; seen: string } | undefined {
  const own = result.gates.find(
    (g) => g.id === "lookup" && g.params.part === "own",
  );
  if (!own) return undefined;
  const reason = String(own.reason);
  const element: ToolElement | undefined =
    own.status === "pass"
      ? "shown"
      : reason === "severalMatches"
        ? Number(own.params.rendered) > 0
          ? "shown"
          : "hidden"
        : HIDDEN.has(reason)
          ? "hidden"
          : ABSENT.has(reason)
            ? "absent"
            : undefined;
  return element ? { element, seen: own.detail } : undefined;
}
