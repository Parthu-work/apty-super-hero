import {
  DEFAULT_READINESS_THRESHOLDS,
  GENERIC_ACCESSIBLE_NAMES,
  type ReadinessThresholdId,
  type ReadinessThresholdValues,
} from "./thresholds.js";
import type {
  DeploymentMode,
  MetricResult,
  PersistenceResult,
  PersistenceRunType,
  PrecomputedAnchorQuality,
  ReachFacts,
  ReadinessAppFacts,
  ReadinessDimensions,
  ReplayVerdict,
  RunType,
  ScoredElement,
  SelectorShape,
  StateInput,
} from "./types.js";

type Thresholds = Readonly<ReadinessThresholdValues>;

export const PERSISTENCE_RUN_TYPES: readonly PersistenceRunType[] = [
  "fresh-document",
  "sibling-record",
  "new-session",
  "next-build",
];

const ALPHA: Record<PersistenceRunType, ReadinessThresholdId> = {
  "fresh-document": "alphaFreshDocument",
  "sibling-record": "alphaSiblingRecord",
  "new-session": "alphaNewSession",
  "next-build": "alphaNextBuild",
};

const CREDIT: Record<Exclude<ReplayVerdict, "ABSENT">, ReadinessThresholdId> = {
  DIRECT_STABLE: "creditDirectStable",
  RECOVERED_STABLE: "creditRecoveredStable",
  POSITIONAL_STABLE: "creditPositionalStable",
  AMBIGUOUS: "creditAmbiguous",
  WRONG_TARGET: "creditWrongTarget",
  NOT_RESOLVED: "creditNotResolved",
  HOST_NOT_RESOLVED: "creditNotResolved",
};

export function isPersistenceRunType(
  runType: RunType,
): runType is PersistenceRunType {
  return (PERSISTENCE_RUN_TYPES as readonly RunType[]).includes(runType);
}

export interface AnalysedElements {
  elements: ScoredElement[];
  chromeDuplicatesRemoved: number;
}

/** E: chrome repeated on several states is counted once per application, at its first occurrence. */
export function analysedElements(elements: ScoredElement[]): AnalysedElements {
  const seenChrome = new Set<string>();
  const kept: ScoredElement[] = [];
  for (const element of elements) {
    if (element.importance === "chrome") {
      if (seenChrome.has(element.key)) continue;
      seenChrome.add(element.key);
    }
    kept.push(element);
  }
  return {
    elements: kept,
    chromeDuplicatesRemoved: elements.length - kept.length,
  };
}

export function importanceWeight(
  element: Pick<ScoredElement, "importance" | "groupOrdinal">,
  t: Thresholds = DEFAULT_READINESS_THRESHOLDS,
): number {
  switch (element.importance) {
    case "control":
      return t.weightControl;
    case "chrome":
      return t.weightChrome;
    case "repeated":
      return element.groupOrdinal < t.repeatedHeadMembers
        ? t.weightRepeatedHead
        : t.weightRepeatedTail;
  }
}

export function verdictCredit(
  verdict: Exclude<ReplayVerdict, "ABSENT">,
  t: Thresholds = DEFAULT_READINESS_THRESHOLDS,
): number {
  return t[CREDIT[verdict]];
}

/** q(e) from the 4.4 table, checked from the q = 0 row upward so the weakest feature decides. */
export function anchorQuality(
  selector: SelectorShape | PrecomputedAnchorQuality,
  t: Thresholds = DEFAULT_READINESS_THRESHOLDS,
): number {
  if ("q" in selector) return Math.min(1, Math.max(0, selector.q));
  const s = selector;
  if (!s.resolved || s.inaccessible || s.ambiguous || s.hasNth) {
    return t.qUnusable;
  }
  if (s.hasHas || s.partial === "*=") return t.qDescendantOrContains;
  if (s.levels >= 3) return t.qDeepPath;
  if (s.levels === 2) {
    return s.allLevelsAttributeAnchored ? t.qTwoLevelsAnchored : t.qDeepPath;
  }
  if (s.tagOnly || s.leafConditions === 0) return t.qTagOnly;
  if (s.partial) return t.qSingleLevelPartial;
  if (s.leafConditions === 1 && s.identityAttributeCount === 1) {
    return t.qSingleIdentityAttribute;
  }
  return t.qSingleLevelMultiCondition;
}

export function isReachable(reach: ReachFacts, mode: DeploymentMode): boolean {
  if (reach.shadow === "closed" || reach.canvasDrawn || reach.inertClickable) {
    return false;
  }
  return !(
    mode === "injected" &&
    reach.frameCrossOrigin &&
    !reach.frameHasAptyScript
  );
}

/** Runs in the frame on the computed name (an `input[type=submit|button]` contributes its value). */
export function isQualityAccessibleName(
  name: string | null | undefined,
  genericNames: readonly string[] = GENERIC_ACCESSIBLE_NAMES,
): boolean {
  const normalised = (name ?? "").replace(/\s+/g, " ").trim().toLowerCase();
  if (normalised === "") return false;
  if (genericNames.includes(normalised)) return false;
  return !/^[\d\s.,]+$/.test(normalised);
}

/** Nearest-rank percentile; null without samples. */
export function percentile(samples: number[], p: number): number | null {
  if (samples.length === 0) return null;
  const sorted = [...samples].sort((a, b) => a - b);
  const rank = Math.max(1, Math.ceil(p * sorted.length));
  return sorted[Math.min(rank, sorted.length) - 1] ?? null;
}

export function readinessTimeScore(
  readyMs: number,
  t: Thresholds = DEFAULT_READINESS_THRESHOLDS,
): number {
  if (readyMs <= t.readyFullScoreMs) return 1;
  if (readyMs >= t.readyZeroScoreMs) return 0;
  return (
    (t.readyZeroScoreMs - readyMs) / (t.readyZeroScoreMs - t.readyFullScoreMs)
  );
}

export function noiseScore(
  busyNonIgnorable: number,
  t: Thresholds = DEFAULT_READINESS_THRESHOLDS,
): number {
  return 1 - Math.min(1, busyNonIgnorable / t.busyDivisor);
}

export function stateIdentifiability(
  states: StateInput[],
  t: Thresholds = DEFAULT_READINESS_THRESHOLDS,
): Array<{ stateKey: string; id: number }> {
  const urlCounts = new Map<string, number>();
  for (const state of states) {
    urlCounts.set(
      state.urlTemplate,
      (urlCounts.get(state.urlTemplate) ?? 0) + 1,
    );
  }
  const byConfidence = {
    high: t.idRouteHigh,
    medium: t.idRouteMedium,
    low: t.idRouteLow,
  };
  return states.map((state) => {
    let id: number;
    if (state.mergedWithAnother) id = t.idMerged;
    else if (urlCounts.get(state.urlTemplate) === 1) {
      id = t.idDistinctUrlTemplate;
    } else id = byConfidence[state.routeConfidence];
    return { stateKey: state.stateKey, id };
  });
}

/** The weakest D1 credit an element earned across its measured pairs; null when it has none. */
export function elementMinCredit(
  element: ScoredElement,
  t: Thresholds = DEFAULT_READINESS_THRESHOLDS,
): number | null {
  let min: number | null = null;
  for (const { runType, verdict } of element.replays) {
    if (!isPersistenceRunType(runType) || verdict === "ABSENT") continue;
    const credit = verdictCredit(verdict, t);
    min = min === null ? credit : Math.min(min, credit);
  }
  return min;
}

function ratio(
  numerator: number,
  denominator: number,
  exclusions: Record<string, number>,
  notMeasured: string,
): MetricResult {
  if (denominator <= 0) {
    return { value: null, numerator, denominator, exclusions, notMeasured };
  }
  return {
    value: (100 * numerator) / denominator,
    numerator,
    denominator,
    exclusions,
  };
}

function weightedOverElements(
  elements: ScoredElement[],
  t: Thresholds,
  measure: (element: ScoredElement) => number,
): MetricResult {
  let numerator = 0;
  let denominator = 0;
  for (const element of elements) {
    const w = importanceWeight(element, t);
    numerator += w * measure(element);
    denominator += w;
  }
  return ratio(numerator, denominator, {}, "no analysed elements");
}

function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

/** Combines measured components only; the weights of unmeasured ones leave the denominator. */
function weightedComponents(
  parts: Array<{ value: number | null; weight: number }>,
): { numerator: number; denominator: number } {
  let numerator = 0;
  let denominator = 0;
  for (const { value, weight } of parts) {
    if (value === null) continue;
    numerator += weight * value;
    denominator += weight;
  }
  return { numerator, denominator };
}

/** D1 (4.3). Elements must already be the analysed set E. */
export function measurePersistence(
  elements: ScoredElement[],
  t: Thresholds = DEFAULT_READINESS_THRESHOLDS,
): PersistenceResult {
  const sums = new Map<PersistenceRunType, { num: number; den: number }>();
  const exclusions = { absent: 0, repeat: 0, notPersistenceRun: 0 };
  let measuredPairs = 0;
  let wrongTargetPairs = 0;
  const wrongTargetStates = new Set<string>();

  for (const element of elements) {
    const w = importanceWeight(element, t);
    for (const { runType, verdict } of element.replays) {
      if (!isPersistenceRunType(runType)) {
        if (runType === "repeat") exclusions.repeat++;
        else exclusions.notPersistenceRun++;
        continue;
      }
      if (verdict === "ABSENT") {
        exclusions.absent++;
        continue;
      }
      measuredPairs++;
      if (verdict === "WRONG_TARGET") {
        wrongTargetPairs++;
        wrongTargetStates.add(element.stateKey);
      }
      const sum = sums.get(runType) ?? { num: 0, den: 0 };
      sum.num += w * verdictCredit(verdict, t);
      sum.den += w;
      sums.set(runType, sum);
    }
  }

  const components: Record<string, number | null> = {};
  let numerator = 0;
  let denominator = 0;
  for (const runType of PERSISTENCE_RUN_TYPES) {
    const sum = sums.get(runType);
    if (!sum || sum.den <= 0) {
      components[runType] = null;
      continue;
    }
    const p = sum.num / sum.den;
    components[runType] = p;
    numerator += t[ALPHA[runType]] * p;
    denominator += t[ALPHA[runType]];
  }

  const base =
    components["fresh-document"] === null
      ? {
          value: null,
          numerator,
          denominator,
          exclusions,
          notMeasured: "no fresh-document run",
        }
      : ratio(numerator, denominator, exclusions, "no fresh-document run");
  return {
    ...base,
    components,
    measuredPairs,
    wrongTargetPairs,
    wrongTargetStates: [...wrongTargetStates].sort(),
  };
}

/** D2 (4.4). */
export function measureAnchorQuality(
  elements: ScoredElement[],
  t: Thresholds = DEFAULT_READINESS_THRESHOLDS,
): MetricResult {
  return weightedOverElements(elements, t, (e) => anchorQuality(e.selector, t));
}

/** D3 (4.5). */
export function measureReachability(
  elements: ScoredElement[],
  mode: DeploymentMode,
  t: Thresholds = DEFAULT_READINESS_THRESHOLDS,
): MetricResult {
  return weightedOverElements(elements, t, (e) =>
    isReachable(e.reach, mode) ? 1 : 0,
  );
}

/** D4 (4.6). */
export function measureScreenIdentifiability(
  states: StateInput[],
  t: Thresholds = DEFAULT_READINESS_THRESHOLDS,
): MetricResult {
  const ids = stateIdentifiability(states, t);
  const numerator = ids.reduce((sum, { id }) => sum + id, 0);
  return ratio(numerator, ids.length, {}, "no states");
}

/**
 * D5 (4.7). `τ` and `ν` are scored per state and averaged over states.
 * `H` takes the hit-test points actually sampled, so a 9-point probe needs 6.
 */
export function measureInteraction(
  elements: ScoredElement[],
  states: StateInput[],
  t: Thresholds = DEFAULT_READINESS_THRESHOLDS,
): MetricResult {
  let notVisible = 0;
  let noHitTest = 0;
  let tested = 0;
  let reached = 0;
  for (const element of elements) {
    if (!element.visible) {
      notVisible++;
      continue;
    }
    const hit = element.hitTest;
    if (!hit || hit.points <= 0) {
      noHitTest++;
      continue;
    }
    tested++;
    if (hit.reached * t.hitTestPoints >= t.hitTestMinReached * hit.points) {
      reached++;
    }
  }
  const h = tested > 0 ? reached / tested : null;

  const tauPerState: number[] = [];
  let statesWithoutReadySamples = 0;
  for (const state of states) {
    const p = percentile(state.readyMsSamples, t.readyPercentile);
    if (p === null) statesWithoutReadySamples++;
    else tauPerState.push(readinessTimeScore(p, t));
  }
  const tau = mean(tauPerState);
  const nu = mean(states.map((s) => noiseScore(s.busyNonIgnorableCount, t)));

  const { numerator, denominator } = weightedComponents([
    { value: h, weight: t.interactionWeightHitTest },
    { value: tau, weight: t.interactionWeightReady },
    { value: nu, weight: t.interactionWeightNoise },
  ]);
  return {
    ...ratio(
      numerator,
      denominator,
      { notVisible, noHitTest, statesWithoutReadySamples },
      "no hit test, ready time or state",
    ),
    components: { hitTest: h, readiness: tau, noise: nu },
  };
}

export function isMultiLocale(
  states: StateInput[],
  app: Pick<ReadinessAppFacts, "multiLocale"> = {},
): boolean {
  return (
    app.multiLocale === true ||
    states.some((s) => s.runTypes.includes("second-locale"))
  );
}

/** D6 (4.8). `n`, `k` and `λ` are plain shares of E; λ counts only for a multi-locale application. */
export function measureSemantics(
  elements: ScoredElement[],
  multiLocale: boolean,
  t: Thresholds = DEFAULT_READINESS_THRESHOLDS,
): MetricResult {
  const total = elements.length;
  if (total === 0) {
    return ratio(0, 0, {}, "no analysed elements");
  }
  const share = (test: (e: ScoredElement) => boolean) =>
    elements.filter(test).length / total;
  const n = share((e) => e.qualityName);
  const k = share(
    (e) => e.hasVerifiedStableTestAttr || e.verifiedStableIdOrName,
  );
  const lambda = multiLocale ? share((e) => e.anchorsTextDerived) : null;
  const numerator =
    t.semanticsWeightName * n +
    t.semanticsWeightStableAnchor * k +
    t.semanticsWeightLocale * (1 - (lambda ?? 0));
  return {
    ...ratio(numerator, 1, {}, "no analysed elements"),
    components: { name: n, stableAnchor: k, textDerivedAnchors: lambda },
  };
}

/** D1–D6 over the analysed set E. */
export function measureDimensions(
  elements: ScoredElement[],
  states: StateInput[],
  app: ReadinessAppFacts = {},
  t: Thresholds = DEFAULT_READINESS_THRESHOLDS,
): ReadinessDimensions {
  return {
    D1: measurePersistence(elements, t),
    D2: measureAnchorQuality(elements, t),
    D3: measureReachability(elements, app.deploymentMode ?? "extension", t),
    D4: measureScreenIdentifiability(states, t),
    D5: measureInteraction(elements, states, t),
    D6: measureSemantics(elements, isMultiLocale(states, app), t),
  };
}
