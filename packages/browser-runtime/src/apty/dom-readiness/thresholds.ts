export type ScoreModel = "legacy" | "legacy-b10" | "dr1";
export const SCORE_MODEL = "dr1" satisfies ScoreModel;

export type ThresholdSource = "design" | "synthetic" | "tenant";

interface ThresholdDefinition {
  default: number;
  min: number;
  max: number;
  note: string;
}

const DEFINITIONS = {
  weightPersistence: { default: 30, min: 0, max: 100, note: "D1 weight" },
  weightAnchorQuality: { default: 25, min: 0, max: 100, note: "D2 weight" },
  weightReachability: { default: 15, min: 0, max: 100, note: "D3 weight" },
  weightScreenIdentifiability: {
    default: 10,
    min: 0,
    max: 100,
    note: "D4 weight",
  },
  weightInteraction: { default: 10, min: 0, max: 100, note: "D5 weight" },
  weightSemantics: { default: 10, min: 0, max: 100, note: "D6 weight" },

  creditDirectStable: {
    default: 1,
    min: 0,
    max: 1,
    note: "D1 credit for DIRECT_STABLE",
  },
  creditRecoveredStable: {
    default: 0.8,
    min: 0,
    max: 1,
    note: "D1 credit for RECOVERED_STABLE",
  },
  creditPositionalStable: {
    default: 0.5,
    min: 0,
    max: 1,
    note: "D1 credit for POSITIONAL_STABLE",
  },
  creditAmbiguous: {
    default: 0.25,
    min: 0,
    max: 1,
    note: "D1 credit for AMBIGUOUS",
  },
  creditWrongTarget: {
    default: 0,
    min: 0,
    max: 1,
    note: "D1 credit for WRONG_TARGET",
  },
  creditNotResolved: {
    default: 0,
    min: 0,
    max: 1,
    note: "D1 credit for NOT_RESOLVED and HOST_NOT_RESOLVED",
  },

  alphaFreshDocument: {
    default: 0.35,
    min: 0.01,
    max: 1,
    note: "D1 α for fresh-document pairs",
  },
  alphaSiblingRecord: {
    default: 0.25,
    min: 0.01,
    max: 1,
    note: "D1 α for sibling-record pairs",
  },
  alphaNewSession: {
    default: 0.25,
    min: 0.01,
    max: 1,
    note: "D1 α for new-session pairs",
  },
  alphaNextBuild: {
    default: 0.15,
    min: 0.01,
    max: 1,
    note: "D1 α for next-build pairs",
  },

  qSingleIdentityAttribute: {
    default: 1,
    min: 0,
    max: 1,
    note: "D2 q: one level, one identity attribute, exact",
  },
  qSingleLevelMultiCondition: {
    default: 0.85,
    min: 0,
    max: 1,
    note: "D2 q: one level, two or more attributes or classes, exact",
  },
  qSingleLevelPartial: {
    default: 0.7,
    min: 0,
    max: 1,
    note: "D2 q: one level, ^= or $= partial on an identity attribute",
  },
  qTwoLevelsAnchored: {
    default: 0.6,
    min: 0,
    max: 1,
    note: "D2 q: two levels, both attribute-anchored",
  },
  qDescendantOrContains: {
    default: 0.45,
    min: 0,
    max: 1,
    note: "D2 q: a :has() descendant or a *= partial",
  },
  qDeepPath: {
    default: 0.35,
    min: 0,
    max: 1,
    note: "D2 q: three or more levels",
  },
  qTagOnly: {
    default: 0.2,
    min: 0,
    max: 1,
    note: "D2 q: tag only (globally unique tag)",
  },
  qUnusable: {
    default: 0,
    min: 0,
    max: 1,
    note: "D2 q: nth-*, ambiguous, not resolved or inaccessible",
  },

  weightControl: {
    default: 1,
    min: 0,
    max: 1,
    note: "w(e) for control elements",
  },
  weightChrome: {
    default: 0.5,
    min: 0,
    max: 1,
    note: "w(e) for chrome elements",
  },
  weightRepeatedHead: {
    default: 1,
    min: 0,
    max: 1,
    note: "w(e) for the first members of a repeated group",
  },
  repeatedHeadMembers: {
    default: 3,
    min: 0,
    max: 1_000,
    note: "Members of a repeated group weighted as the head",
  },
  weightRepeatedTail: {
    default: 0.25,
    min: 0,
    max: 1,
    note: "w(e) for repeated-group members after the head",
  },

  idDistinctUrlTemplate: {
    default: 1,
    min: 0,
    max: 1,
    note: "D4 id(s): a urlTemplate no other state shares",
  },
  idRouteHigh: {
    default: 0.8,
    min: 0,
    max: 1,
    note: "D4 id(s): same URL, route confidence high",
  },
  idRouteMedium: {
    default: 0.5,
    min: 0,
    max: 1,
    note: "D4 id(s): route confidence medium",
  },
  idRouteLow: {
    default: 0.2,
    min: 0,
    max: 1,
    note: "D4 id(s): structure hash only (route confidence low)",
  },
  idMerged: {
    default: 0,
    min: 0,
    max: 1,
    note: "D4 id(s): two observed screens share one RouteKey",
  },

  readyFullScoreMs: {
    default: 1_000,
    min: 0,
    max: 60_000,
    note: "D5 τ is 1 at or below this p90 ready time",
  },
  readyZeroScoreMs: {
    default: 5_000,
    min: 1,
    max: 60_000,
    note: "D5 τ is 0 at or above this p90 ready time",
  },
  readyPercentile: {
    default: 0.9,
    min: 0.5,
    max: 1,
    note: "Percentile of ready-time samples per state",
  },
  busyDivisor: {
    default: 5,
    min: 1,
    max: 1_000,
    note: "D5 ν: busy non-ignorable elements that drive ν to 0",
  },
  interactionWeightHitTest: {
    default: 0.6,
    min: 0,
    max: 1,
    note: "D5 weight of H",
  },
  interactionWeightReady: {
    default: 0.25,
    min: 0,
    max: 1,
    note: "D5 weight of τ",
  },
  interactionWeightNoise: {
    default: 0.15,
    min: 0,
    max: 1,
    note: "D5 weight of ν",
  },
  hitTestMinReached: {
    default: 6,
    min: 1,
    max: 9,
    note: "Hit-test points that must land on the element",
  },
  hitTestPoints: {
    default: 9,
    min: 1,
    max: 9,
    note: "Hit-test points sampled per element",
  },

  semanticsWeightName: {
    default: 0.4,
    min: 0,
    max: 1,
    note: "D6 weight of n (quality accessible name)",
  },
  semanticsWeightStableAnchor: {
    default: 0.4,
    min: 0,
    max: 1,
    note: "D6 weight of k (verified-stable test attribute, id or name)",
  },
  semanticsWeightLocale: {
    default: 0.2,
    min: 0,
    max: 1,
    note: "D6 weight of 1 − λ (text-derived anchors, multi-locale only)",
  },

  gradeExcellent: {
    default: 90,
    min: 0,
    max: 100,
    note: "Lowest score graded Excellent",
  },
  gradeGood: {
    default: 80,
    min: 0,
    max: 100,
    note: "Lowest score graded Good",
  },
  gradeFair: {
    default: 70,
    min: 0,
    max: 100,
    note: "Lowest score graded Fair",
  },
  gradeNeedsAttention: {
    default: 50,
    min: 0,
    max: 100,
    note: "Lowest score graded Needs attention",
  },

  gateCanvasViewportShare: {
    default: 0.3,
    min: 0,
    max: 1,
    note: "G4: share of the frame viewport a pointer-listening canvas must cover",
  },
  gateWrongTargetShare: {
    default: 0.02,
    min: 0,
    max: 1,
    note: "G5: WRONG_TARGET share of D1 pairs above which the gate triggers",
  },

  confidenceHighMinStates: {
    default: 3,
    min: 1,
    max: 1_000,
    note: "HIGH: minimum states",
  },
  confidenceHighSiblingOrSessionShare: {
    default: 0.6,
    min: 0,
    max: 1,
    note: "HIGH: share of states with a sibling-record or new-session run",
  },
  confidenceHighMinElements: {
    default: 50,
    min: 1,
    max: 1_000_000,
    note: "HIGH: minimum analysed elements",
  },
  confidenceHighChecklistShare: {
    default: 0.7,
    min: 0,
    max: 1,
    note: "HIGH: share of the SE coverage checklist answered",
  },
  confidenceMediumMinElements: {
    default: 10,
    min: 1,
    max: 1_000_000,
    note: "MEDIUM: minimum analysed elements",
  },

  effortMinutesPerElement: {
    default: 10,
    min: 0,
    max: 1_000,
    note: "SE minutes per residual element",
  },
  effortMinutesPerGate: {
    default: 120,
    min: 0,
    max: 10_000,
    note: "SE minutes per gated state",
  },
  residualMaxAnchorQuality: {
    default: 0.45,
    min: 0,
    max: 1,
    note: "An element with q below this is residual",
  },
  residualMinCredit: {
    default: 0.5,
    min: 0,
    max: 1,
    note: "An element with a D1 credit below this is residual",
  },
} as const satisfies Record<string, ThresholdDefinition>;

export type ReadinessThresholdId = keyof typeof DEFINITIONS;
export type ReadinessThresholdValues = Record<ReadinessThresholdId, number>;

export interface ReadinessThresholdEntry extends ThresholdDefinition {
  id: ReadinessThresholdId;
  verified: boolean;
  source: ThresholdSource;
}

const IDS = Object.keys(DEFINITIONS) as ReadinessThresholdId[];

export const READINESS_THRESHOLDS: readonly ReadinessThresholdEntry[] = IDS.map(
  (id) => ({
    id,
    ...DEFINITIONS[id],
    verified: false,
    source: "design",
  }),
);

export const DEFAULT_READINESS_THRESHOLDS: Readonly<ReadinessThresholdValues> =
  Object.fromEntries(
    IDS.map((id) => [id, DEFINITIONS[id].default]),
  ) as ReadinessThresholdValues;

/** Names that fail D6 `n` on their own; empty and digit-only names fail too. */
export const GENERIC_ACCESSIBLE_NAMES: readonly string[] = [
  "button",
  "click here",
  "icon",
];

interface Constraint {
  ids: readonly ReadinessThresholdId[];
  reason: string;
  holds: (v: ReadinessThresholdValues) => boolean;
}

const sumsTo = (ids: readonly ReadinessThresholdId[], total: number) => {
  return (v: ReadinessThresholdValues) =>
    Math.abs(ids.reduce((sum, id) => sum + v[id], 0) - total) < 1e-9;
};

const DIMENSION_WEIGHTS = [
  "weightPersistence",
  "weightAnchorQuality",
  "weightReachability",
  "weightScreenIdentifiability",
  "weightInteraction",
  "weightSemantics",
] as const;
const INTERACTION_WEIGHTS = [
  "interactionWeightHitTest",
  "interactionWeightReady",
  "interactionWeightNoise",
] as const;
const SEMANTICS_WEIGHTS = [
  "semanticsWeightName",
  "semanticsWeightStableAnchor",
  "semanticsWeightLocale",
] as const;
const GRADE_BANDS = [
  "gradeExcellent",
  "gradeGood",
  "gradeFair",
  "gradeNeedsAttention",
] as const;

const CONSTRAINTS: readonly Constraint[] = [
  {
    ids: DIMENSION_WEIGHTS,
    reason: "dimension weights must sum to 100",
    holds: sumsTo(DIMENSION_WEIGHTS, 100),
  },
  {
    ids: INTERACTION_WEIGHTS,
    reason: "D5 component weights must sum to 1",
    holds: sumsTo(INTERACTION_WEIGHTS, 1),
  },
  {
    ids: SEMANTICS_WEIGHTS,
    reason: "D6 component weights must sum to 1",
    holds: sumsTo(SEMANTICS_WEIGHTS, 1),
  },
  {
    ids: ["readyFullScoreMs", "readyZeroScoreMs"],
    reason: "readyFullScoreMs must be below readyZeroScoreMs",
    holds: (v) => v.readyFullScoreMs < v.readyZeroScoreMs,
  },
  {
    ids: ["hitTestMinReached", "hitTestPoints"],
    reason: "hitTestMinReached must not exceed hitTestPoints",
    holds: (v) => v.hitTestMinReached <= v.hitTestPoints,
  },
  {
    ids: GRADE_BANDS,
    reason: "grade bands must descend",
    holds: (v) =>
      v.gradeExcellent > v.gradeGood &&
      v.gradeGood > v.gradeFair &&
      v.gradeFair > v.gradeNeedsAttention,
  },
];

export interface ActiveReadinessOverride {
  id: ReadinessThresholdId;
  value: number;
  default: number;
}

export interface RejectedReadinessOverride {
  id: string;
  value: unknown;
  reason: string;
}

export interface ResolvedReadinessThresholds {
  values: ReadinessThresholdValues;
  active: ActiveReadinessOverride[];
  rejected: RejectedReadinessOverride[];
}

function isThresholdId(id: string): id is ReadinessThresholdId {
  return Object.hasOwn(DEFINITIONS, id);
}

/** Validates overrides against the registry; nothing out of bounds or breaking a cross-field rule is applied silently. */
export function resolveReadinessThresholds(
  overrides?: unknown,
): ResolvedReadinessThresholds {
  const values: ReadinessThresholdValues = { ...DEFAULT_READINESS_THRESHOLDS };
  let active: ActiveReadinessOverride[] = [];
  const rejected: RejectedReadinessOverride[] = [];
  if (overrides && typeof overrides === "object" && !Array.isArray(overrides)) {
    for (const [id, value] of Object.entries(overrides)) {
      if (!isThresholdId(id)) {
        rejected.push({ id, value, reason: "unknown threshold" });
        continue;
      }
      const def = DEFINITIONS[id];
      if (typeof value !== "number" || !Number.isFinite(value)) {
        rejected.push({ id, value, reason: "not a number" });
      } else if (value < def.min || value > def.max) {
        rejected.push({ id, value, reason: `outside ${def.min}–${def.max}` });
      } else if (value !== def.default) {
        values[id] = value;
        active.push({ id, value, default: def.default });
      }
    }
  }
  for (const constraint of CONSTRAINTS) {
    if (constraint.holds(values)) continue;
    for (const id of constraint.ids) {
      const override = active.find((a) => a.id === id);
      if (!override) continue;
      rejected.push({ id, value: override.value, reason: constraint.reason });
      values[id] = DEFINITIONS[id].default;
    }
    active = active.filter((a) => !constraint.ids.includes(a.id));
  }
  return { values, active, rejected };
}
