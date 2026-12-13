/**
 * From what the frames answered (R0 captures, later replays, frame facts)
 * to the scorer's input (DOM Readiness design, sections 3 and 4). Pure: no
 * chrome, clock or randomness; `collect.ts` gathers the evidence.
 */
import type {
  CanvasFacts,
  ReadinessCaptureResult,
  ReadinessElementFacts,
  ReadinessFrameFacts,
  ReadinessReplayResult,
  ReplayedElementSelections,
  VerifySelection,
} from "@apty/dom-snapshot";
import { isIndependentRun, type RunType } from "../dom-evidence/run-types.js";
import type { FrameAccessibilitySummary } from "../frame-tree.js";
import type { RouteKeyConfidence } from "../route-key.js";
import type {
  ApplicationFrameFact,
  CanvasFact,
  ClosedShadowHostFact,
  ConfigId,
  ConfigScoreInput,
  CspFact,
  DeploymentMode,
  ReadinessAppFacts,
  ReplayPair,
  ReplayVerdict,
  ScoredElement,
  SelectorShape,
  StateInput,
} from "./types.js";

/** One later run in one frame, with the run type it earned (`classifyRun`). */
export interface ReadinessReplayRun {
  runType: RunType;
  result: ReadinessReplayResult;
}

export interface ReadinessFrameEvidence {
  frameKey: string;
  crossOrigin: boolean;
  /** The frame's origin is listed as having Apty's script (injected mode). */
  hasAptyScript: boolean;
  capture: ReadinessCaptureResult;
  replays: ReadinessReplayRun[];
  facts?: ReadinessFrameFacts;
}

export interface ReadinessStateEvidence {
  stateKey: string;
  urlTemplate: string;
  routeConfidence: RouteKeyConfidence;
  mergedWithAnother: boolean;
  /** `initial`, then the type each later run earned. */
  runTypes: RunType[];
  readyMsSamples: number[];
  /** Not measured by the capture yet; 0 unless the caller knows better. */
  busyNonIgnorableCount: number;
  frames: ReadinessFrameEvidence[];
}

export interface ReadinessAdapterOptions {
  /** The config id the frames captured the Baseline under. */
  baselineId: string;
  /** The config id of Baseline + proposal, when one was captured. */
  configuredId?: string;
  deploymentMode?: DeploymentMode;
  multiLocale?: boolean;
  csp?: CspFact;
  frames?: FrameAccessibilitySummary;
  /** A frame failed to answer the capture, or the run stopped early. */
  partial?: boolean;
  nonStandardViewport?: boolean;
}

export interface ReadinessInputs {
  baseline: ConfigScoreInput;
  configured?: ConfigScoreInput;
}

const TEXT_DERIVED_ATTRIBUTES =
  /\[(?:aria-label|title|placeholder|alt|value)[~|^$*]?=/i;
const TEXT_PSEUDO = /:(?:contains|has-text|text)\(/i;

/** The selection anchors on `aria-label`, `title`, `placeholder`, `alt`, `value` or text, so a translation can break it (D6 λ). */
export function anchorsTextDerived(
  selection: Pick<VerifySelection, "selector" | "hostChain">,
): boolean {
  return [selection.selector, ...(selection.hostChain ?? [])].some(
    (part) => TEXT_DERIVED_ATTRIBUTES.test(part) || TEXT_PSEUDO.test(part),
  );
}

function elementId(key: string, ordinal: number): string {
  return `${key}#${ordinal}`;
}

function byElement<T extends { key: string; ordinal: number }>(
  items: readonly T[],
): Map<string, T> {
  return new Map(
    items.map((item) => [elementId(item.key, item.ordinal), item]),
  );
}

function verdictFor(
  replay: ReplayedElementSelections | undefined,
  configId: string,
  baselineId: string,
): ReplayVerdict | null {
  const verdict = (replay?.byConfig[configId] ?? replay?.byConfig[baselineId])
    ?.verdict;
  return verdict ?? null;
}

/** The playback part of the shape, from the latest run where the element was present. */
function selectorShape(
  selection: VerifySelection,
  verdicts: readonly ReplayVerdict[],
): SelectorShape {
  const latest = [...verdicts].reverse().find((v) => v !== "ABSENT");
  return {
    ...selection.shape,
    ambiguous: latest === "AMBIGUOUS" || latest === "WRONG_TARGET",
    resolved:
      latest !== undefined &&
      latest !== "NOT_RESOLVED" &&
      latest !== "HOST_NOT_RESOLVED",
    inaccessible: false,
  };
}

/** The same identifier value on the same key in R0 and in at least one later independent run. */
function stableAcrossRuns(
  own: ReadinessElementFacts,
  later: readonly ReadinessElementFacts[],
): { testAttr: boolean; idOrName: boolean } {
  return {
    testAttr: own.testAttribute !== "" && later.length > 0,
    idOrName: later.some(
      (facts) =>
        (own.idHash !== null && facts.idHash === own.idHash) ||
        (own.nameHash !== null && facts.nameHash === own.nameHash),
    ),
  };
}

function scoredElementsForFrame(
  state: ReadinessStateEvidence,
  frame: ReadinessFrameEvidence,
  configId: string,
  baselineId: string,
): ScoredElement[] {
  const selections = byElement(frame.capture.selections);
  const selfReplays = byElement(frame.capture.selfReplays);
  const hitTests = byElement(frame.facts?.hitTests ?? []);
  const laterRuns = frame.replays.map((run) => ({
    runType: run.runType,
    replays: byElement(run.result.replays),
    elements: byElement(run.result.elements),
  }));
  const independent = laterRuns.filter((run) => isIndependentRun(run.runType));
  const scored: ScoredElement[] = [];
  for (const facts of frame.capture.elements) {
    const id = elementId(facts.key, facts.ordinal);
    const captured = selections.get(id);
    const selection =
      captured?.byConfig[configId] ?? captured?.byConfig[baselineId];
    if (!selection) continue;
    const replays: ReplayPair[] = [];
    const playback: ReplayVerdict[] = [];
    const self = verdictFor(selfReplays.get(id), configId, baselineId);
    if (self) playback.push(self);
    for (const run of laterRuns) {
      const verdict = verdictFor(run.replays.get(id), configId, baselineId);
      if (!verdict) continue;
      replays.push({ runType: run.runType, verdict });
      if (isIndependentRun(run.runType)) playback.push(verdict);
    }
    const laterFacts = independent
      .map((run) => run.elements.get(id))
      .filter((f): f is ReadinessElementFacts => f !== undefined);
    const stable = stableAcrossRuns(facts, laterFacts);
    const hit = hitTests.get(id);
    scored.push({
      key: `${frame.frameKey}\u0000${id}`,
      stateKey: state.stateKey,
      frameKey: frame.frameKey,
      importance: facts.importance,
      groupOrdinal: facts.ordinal,
      selector: selectorShape(selection, playback),
      reach: {
        frameCrossOrigin: frame.crossOrigin,
        frameHasAptyScript: frame.hasAptyScript,
        shadow: facts.shadow,
        canvasDrawn: false,
        inertClickable: facts.inert || facts.ariaHiddenClickable,
      },
      visible: facts.visible,
      hitTest: hit ? { points: hit.points, reached: hit.reached } : null,
      qualityName: facts.qualityName,
      hasVerifiedStableTestAttr: stable.testAttr,
      verifiedStableIdOrName: stable.idOrName,
      anchorsTextDerived: anchorsTextDerived(selection),
      replays,
    });
  }
  return scored;
}

function stateInput(state: ReadinessStateEvidence): StateInput {
  return {
    stateKey: state.stateKey,
    urlTemplate: state.urlTemplate,
    routeConfidence: state.routeConfidence,
    mergedWithAnother: state.mergedWithAnother,
    readyMsSamples: [...state.readyMsSamples],
    busyNonIgnorableCount: state.busyNonIgnorableCount,
    runTypes: [...state.runTypes],
  };
}

function canvasFact(
  stateKey: string,
  frameKey: string,
  canvas: CanvasFacts,
): CanvasFact {
  return {
    stateKey,
    frameKey,
    viewportShare: canvas.viewportShare,
    pointerListeners: canvas.hasPointerListener,
    domControlsOver: canvas.domControlsOver,
  };
}

/** Facts that do not depend on the config: frames, closed roots, canvases, CSP and how complete the capture was. */
export function readinessAppFacts(
  states: readonly ReadinessStateEvidence[],
  options: Omit<ReadinessAdapterOptions, "baselineId" | "configuredId">,
): ReadinessAppFacts {
  const closedShadowHosts: ClosedShadowHostFact[] = [];
  const applicationFrames: ApplicationFrameFact[] = [];
  const canvases: CanvasFact[] = [];
  let budgetPartialFrames = 0;
  for (const state of states) {
    for (const frame of state.frames) {
      applicationFrames.push({
        stateKey: state.stateKey,
        frameKey: frame.frameKey,
        crossOrigin: frame.crossOrigin,
        hasAptyScript: frame.hasAptyScript,
      });
      if (frame.capture.closedShadowTargets > 0) {
        closedShadowHosts.push({
          stateKey: state.stateKey,
          frameKey: frame.frameKey,
          targets: frame.capture.closedShadowTargets,
        });
      }
      if (frame.capture.partial) budgetPartialFrames++;
      for (const canvas of frame.facts?.canvases ?? []) {
        canvases.push(canvasFact(state.stateKey, frame.frameKey, canvas));
      }
    }
  }
  return {
    deploymentMode: options.deploymentMode ?? "extension",
    multiLocale: options.multiLocale ?? false,
    ...(options.frames ? { frames: options.frames } : {}),
    closedShadowHosts,
    applicationFrames,
    csp: options.csp ?? { status: "unverified" },
    canvases,
    coverageChecklistAnswered: null,
    partial: options.partial ?? false,
    budgetPartialFrames,
    nonStandardViewport: options.nonStandardViewport ?? false,
  };
}

function configInput(
  configId: ConfigId,
  captureId: string,
  states: readonly ReadinessStateEvidence[],
  options: ReadinessAdapterOptions,
  app: ReadinessAppFacts,
): ConfigScoreInput {
  return {
    configId,
    elements: states.flatMap((state) =>
      state.frames.flatMap((frame) =>
        scoredElementsForFrame(state, frame, captureId, options.baselineId),
      ),
    ),
    states: states.map(stateInput),
    app,
  };
}

/** The Baseline input, and the Configured one when a proposal was captured. */
export function buildReadinessInputs(
  states: readonly ReadinessStateEvidence[],
  options: ReadinessAdapterOptions,
): ReadinessInputs {
  const app = readinessAppFacts(states, options);
  const baseline = configInput(
    "baseline",
    options.baselineId,
    states,
    options,
    app,
  );
  return options.configuredId
    ? {
        baseline,
        configured: configInput(
          "configured",
          options.configuredId,
          states,
          options,
          app,
        ),
      }
    : { baseline };
}
