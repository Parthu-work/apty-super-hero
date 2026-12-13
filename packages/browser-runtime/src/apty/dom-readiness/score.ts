import {
  DEFAULT_FRAME_ACCESSIBILITY,
  isScoreMeaningful,
} from "../dom-health-scoring.js";
import {
  assessReadinessConfidence,
  readinessEvidenceState,
} from "./confidence.js";
import { estimateEffort } from "./effort.js";
import { evaluateGates } from "./gates.js";
import { analysedElements, measureDimensions } from "./metrics.js";
import {
  DEFAULT_READINESS_THRESHOLDS,
  type ReadinessThresholdId,
  type ReadinessThresholdValues,
  SCORE_MODEL,
  type ScoreModel,
} from "./thresholds.js";
import type {
  BaselineConfiguredResult,
  ConfigScoreInput,
  ReadinessDimensions,
  ReadinessGrade,
  ReadinessScoreResult,
  RunType,
  RunTypesMeasuredRow,
  StateInput,
} from "./types.js";

const DIMENSION_WEIGHT: Record<
  keyof ReadinessDimensions,
  ReadinessThresholdId
> = {
  D1: "weightPersistence",
  D2: "weightAnchorQuality",
  D3: "weightReachability",
  D4: "weightScreenIdentifiability",
  D5: "weightInteraction",
  D6: "weightSemantics",
};

const RUN_TYPES: readonly RunType[] = [
  "initial",
  "fresh-document",
  "sibling-record",
  "new-session",
  "next-build",
  "second-locale",
  "repeat",
];

export function gradeForReadinessScore(
  score: number,
  t: Readonly<ReadinessThresholdValues> = DEFAULT_READINESS_THRESHOLDS,
): ReadinessGrade {
  if (score >= t.gradeExcellent) return "Excellent";
  if (score >= t.gradeGood) return "Good";
  if (score >= t.gradeFair) return "Fair";
  if (score >= t.gradeNeedsAttention) return "Needs attention";
  return "High risk";
}

/** `Score_C = Σ weight_d × D_d / 100`, or null when any dimension is unmeasured. */
export function weightedReadinessScore(
  dimensions: ReadinessDimensions,
  t: Readonly<ReadinessThresholdValues> = DEFAULT_READINESS_THRESHOLDS,
): number | null {
  let sum = 0;
  for (const key of Object.keys(DIMENSION_WEIGHT) as Array<
    keyof ReadinessDimensions
  >) {
    const value = dimensions[key].value;
    if (value === null) return null;
    sum += (t[DIMENSION_WEIGHT[key]] * value) / 100;
  }
  // Float sums such as 89.49999999 must round as the 89.5 they represent.
  return Math.round(Math.round(sum * 1e6) / 1e6);
}

export function runTypesMeasured(states: StateInput[]): RunTypesMeasuredRow[] {
  return states.map((state) => ({
    stateKey: state.stateKey,
    measured: Object.fromEntries(
      RUN_TYPES.map((type) => [type, state.runTypes.includes(type)]),
    ) as Record<RunType, boolean>,
  }));
}

export function computeReadinessScore(
  input: ConfigScoreInput,
): ReadinessScoreResult {
  const t = input.thresholds ?? DEFAULT_READINESS_THRESHOLDS;
  const app = input.app ?? {};
  const { elements, chromeDuplicatesRemoved } = analysedElements(
    input.elements,
  );
  const dimensions = measureDimensions(elements, input.states, app, t);
  const gates = evaluateGates(elements, input.states, app, dimensions.D1, t);
  const quickScan = dimensions.D1.value === null;
  const evidenceState = readinessEvidenceState(
    elements.length,
    app.frames ?? DEFAULT_FRAME_ACCESSIBILITY,
    !quickScan,
  );
  const score =
    isScoreMeaningful(evidenceState) && !quickScan
      ? weightedReadinessScore(dimensions, t)
      : null;
  let grade: ReadinessGrade = "Not assessed";
  if (score !== null) {
    grade = gates.some((g) => g.triggered)
      ? "Blocked"
      : gradeForReadinessScore(score, t);
  }
  return {
    scoreModel: SCORE_MODEL,
    configId: input.configId,
    score,
    grade,
    quickScan,
    evidenceState,
    analysedElements: elements.length,
    chromeDuplicatesRemoved,
    dimensions,
    gates,
    confidence: assessReadinessConfidence(
      input.states,
      elements.length,
      app,
      t,
    ),
    effort: estimateEffort(elements, input.states, gates, t),
    runTypesMeasured: runTypesMeasured(input.states),
  };
}

interface ScoredByModel {
  scoreModel?: ScoreModel;
  score: number | null;
}

/** A result without `scoreModel` predates versioning and is `legacy`. */
export function scoreModelOf(result: { scoreModel?: ScoreModel }): ScoreModel {
  return result.scoreModel ?? "legacy";
}

export function assertComparable(
  a: { scoreModel?: ScoreModel },
  b: { scoreModel?: ScoreModel },
): void {
  const modelA = scoreModelOf(a);
  const modelB = scoreModelOf(b);
  if (modelA !== modelB) {
    throw new Error(
      `Scores from different models cannot be compared: ${modelA} vs ${modelB}`,
    );
  }
}

/** `configured − baseline`, or null when either score is missing or the models differ. */
export function scoreUplift(
  baseline: ScoredByModel,
  configured: ScoredByModel,
): number | null {
  if (scoreModelOf(baseline) !== scoreModelOf(configured)) return null;
  if (baseline.score === null || configured.score === null) return null;
  return configured.score - baseline.score;
}

export function computeBaselineConfigured(
  baselineInput: ConfigScoreInput,
  configuredInput?: ConfigScoreInput,
): BaselineConfiguredResult {
  const baseline = computeReadinessScore(baselineInput);
  const configured = configuredInput
    ? computeReadinessScore(configuredInput)
    : undefined;
  const headline = configured ?? baseline;
  return {
    scoreModel: SCORE_MODEL,
    score: headline.score,
    grade: headline.grade,
    baseline,
    ...(configured ? { configured } : {}),
    uplift: configured ? scoreUplift(baseline, configured) : null,
  };
}
