/**
 * Apty DOM Readiness scoring engine.
 *
 * Pure and deterministic: given the DOM Health snapshot(s) collected for one
 * audit run (see `dom-health.ts`), computes the same score every time. Never
 * calls a browser API and never asks an LLM to judge anything — per the
 * product spec, "the LLM MUST NOT calculate the numeric score."
 *
 * Unlike the previous version of this module, it does NOT re-derive
 * selector quality from raw attribute presence/shape. All of that
 * measurement — candidate generation, live `querySelectorAll` uniqueness
 * and target-identity verification, ignore/partial/contextual recovery,
 * cross-snapshot stability, hit testing — already happened in-page inside
 * `@apty/dom-snapshot`'s collector (the only place that can touch
 * the live DOM). This module's only job is to aggregate and weight numbers
 * that are already real, verified evidence, and to explain the result from
 * that same evidence (spec sections 26-29): no invented measurements, no
 * "unique but wrong" or "ambiguous" candidate ever counted as a success.
 */

import type {
  AnalysisCoverage,
  CollectorPerformance,
  DomHealthIframeInfo,
  DomHealthShadowDomInfo,
  DomHealthSnapshot,
  DomHealthZIndexInfo,
  DuplicateIdStats,
  ElementPathSample,
  ElementSelectorReport,
  ExcludedRootSummary,
  FrameSelectorStats,
  VirtualizedListSummary,
} from "@apty/dom-snapshot";
import {
  AUDIT_PROFILE_NAME,
  DEFAULT_COLLECTOR_BUDGET,
  DEFAULT_SELECTION_PROFILE,
  LEGACY_SELECTION_PROFILE,
  NO_VIRTUALIZED_LISTS,
  type SelectionProfile,
} from "@apty/dom-snapshot";
import { DOM_HEALTH_THRESHOLDS, threshold } from "./dom-health-thresholds.js";
import {
  type DesEvidence,
  desEvidenceFor,
  type ElementExplanation,
  explainElement,
} from "./element-explanation.js";
import type { FrameInventoryEntry } from "./frame-audit.js";
import type { FrameAccessibilitySummary } from "./frame-tree.js";

export type DomHealthMetricKey =
  | "automaticSelection"
  | "selectorStability"
  | "recoveryEfficacy"
  | "selectorComplexity"
  | "ambiguityRisk"
  | "hitTestTargetability"
  | "domVolatility"
  | "accessibilitySignal";

export type DomHealthMetrics = Record<DomHealthMetricKey, number>;

export type DomHealthGrade =
  | "EXCELLENT"
  | "GOOD"
  | "FAIR"
  | "NEEDS_ATTENTION"
  | "HIGH_RISK"
  /** No numeric score exists — see `EvidenceState`. Never paired with a non-null `score`, and never chosen by anything other than `determineEvidenceState`. */
  | "NOT_ASSESSED";

export type DomHealthConfidence = "HIGH" | "MEDIUM" | "LOW";

/** A ceiling on the confidence an audit may report, and why. */
export interface ConfidenceCap {
  cap: DomHealthConfidence;
  reason: string;
}

const CONFIDENCE_ORDER: DomHealthConfidence[] = ["LOW", "MEDIUM", "HIGH"];

export function applyConfidenceCaps(
  confidence: DomHealthConfidence,
  caps: readonly ConfidenceCap[],
): DomHealthConfidence {
  return caps.reduce<DomHealthConfidence>(
    (current, { cap }) =>
      CONFIDENCE_ORDER.indexOf(cap) < CONFIDENCE_ORDER.indexOf(current)
        ? cap
        : current,
    confidence,
  );
}

/** Above this share of unreadable frames, the audit did not see most of the page. Unverified threshold: "most" read literally. */
const MAX_UNREADABLE_FRAME_SHARE =
  DOM_HEALTH_THRESHOLDS.maxUnreadableFrameShare.default;

const NO_PERFORMANCE: CollectorPerformance = {
  timings: { ignoredRootsMs: 0, classifyMs: 0, analyzeMs: 0, totalMs: 0 },
  longestSliceMs: 0,
  longestStepMs: 0,
  yields: 0,
  limits: { ...DEFAULT_COLLECTOR_BUDGET },
  partialReasons: [],
};

const NO_DUPLICATE_IDS: DuplicateIdStats = {
  valuesDuplicatedWithinARoot: 0,
  valuesDuplicatedPageWide: 0,
  elementsWithDuplicatedId: 0,
  sampleValues: [],
};

/** Above this share of a virtualized list's declared rows left unrendered, confidence is LOW. Unverified threshold: "large" read as "most". */
const MAX_UNSEEN_VIRTUALIZED_SHARE =
  DOM_HEALTH_THRESHOLDS.maxUnseenVirtualizedShare.default;

/**
 * A cap for virtualized lists (WP B4): the audit only saw the rendered
 * rows, so the result is partial coverage, never a clean pass. MEDIUM when
 * most declared rows were seen, LOW when most were not, MEDIUM when the
 * total is unknown.
 * @internal
 */
export function virtualizedListCap(
  virtualized: VirtualizedListSummary | undefined,
): ConfidenceCap | null {
  if (!virtualized || virtualized.containers === 0) return null;
  const { containers, observedItems, declaredTotal } = virtualized;
  if (declaredTotal === null) {
    return {
      cap: "MEDIUM",
      reason: `${containers} virtualized list(s) render only the rows in view (${observedItems} rendered); how many rows exist is unknown, so the rest were not audited.`,
    };
  }
  const unseen = Math.max(0, declaredTotal - observedItems);
  const share = declaredTotal > 0 ? unseen / declaredTotal : 0;
  return {
    cap: share > threshold("maxUnseenVirtualizedShare") ? "LOW" : "MEDIUM",
    reason: `${containers} virtualized list(s) render ${observedItems} of ${declaredTotal} declared rows; the other ${unseen} were not audited.`,
  };
}

/**
 * Caps for an audit that could not see the application (brief section
 * 4.10): most frames unreadable, or every application frame unreadable
 * while the shell around it was read (LN's portal with the LN frame
 * blocked, athenaOne's frameset with `GlobalWrapper` blocked).
 */
export function frameConfidenceCaps(
  frameAccessibility: FrameAccessibilitySummary,
  frames: readonly FrameInventoryEntry[],
): ConfidenceCap[] {
  const caps: ConfidenceCap[] = [];
  const unreadable =
    frameAccessibility.framesFailed + frameAccessibility.framesInaccessible;
  if (
    frameAccessibility.framesTotal > 0 &&
    unreadable / frameAccessibility.framesTotal >
      threshold("maxUnreadableFrameShare")
  ) {
    caps.push({
      cap: "LOW",
      reason: `${unreadable} of ${frameAccessibility.framesTotal} frames could not be inspected.`,
    });
  }
  const applicationFrames = frames.filter((f) => f.role === "application");
  if (
    applicationFrames.length > 0 &&
    applicationFrames.every((f) => f.status !== "captured") &&
    frames.some((f) => f.status === "captured")
  ) {
    caps.push({
      cap: "LOW",
      reason: `No application frame could be inspected (${applicationFrames.map((f) => f.key).join(", ")}); only the frames around it were.`,
    });
  }
  return caps;
}

/**
 * Evidence completeness/quality — deliberately separate from the score
 * itself (forensic audit RC-3). "No interactive elements found" and
 * "genuinely excellent" must never collapse into the same number just
 * because both divide-by-zero to the same default:
 *
 * - HEALTHY_EVIDENCE: real elements were analyzed, and every frame that was
 *   supposed to answer, did — the score is meaningful.
 * - PARTIAL_EVIDENCE: real elements were analyzed, but at least one frame
 *   could not be inspected — the score is meaningful for what WAS seen, but
 *   coverage is incomplete (see the caller's coverage/risk reporting).
 * - NO_EVIDENCE: every frame that should have answered, did, and genuinely
 *   found zero interactive elements — the page may really be empty, but
 *   this is a "nothing to score" state, never a perfect one.
 * - INACCESSIBLE: zero interactive elements were found, AND at least one
 *   frame could not be inspected — "genuinely empty" cannot honestly be
 *   claimed, because part of the picture is missing.
 * - FAILED: not even the frames we could reach answered — there is no
 *   evidence at all.
 * - INCOMPLETE_EVIDENCE: application-level only (see `application-scoring.ts`'s
 *   `determineApplicationEvidenceState`) — real per-element evidence exists
 *   and every reachable frame answered, but real APPLICATION/navigation
 *   coverage did not: a meaningful share of detected navigation candidates
 *   were never explored, and/or at least one backtracking restoration
 *   failed, so states beyond the failure point were never reached either.
 *   This is the direct fix for "the tool reported 92/100 on an application
 *   that was never actually comprehensively explored": no score is
 *   reported (`isScoreMeaningful` is false for it, so `score` is null and
 *   the grade is NOT_ASSESSED); the per-element evidence stays in the
 *   result for what WAS seen.
 * - NOT_ASSESSED: the audit never attempted to collect evidence in the
 *   first place (e.g. an unsupported page) — set by the caller, never by
 *   `determineEvidenceState`.
 */
export type EvidenceState =
  | "HEALTHY_EVIDENCE"
  | "PARTIAL_EVIDENCE"
  | "NO_EVIDENCE"
  | "INACCESSIBLE"
  | "INCOMPLETE_EVIDENCE"
  | "FAILED"
  | "NOT_ASSESSED";

export const DEFAULT_FRAME_ACCESSIBILITY: FrameAccessibilitySummary = {
  framesTotal: 1,
  framesAccessible: 1,
  framesFailed: 0,
  framesInaccessible: 0,
};

/**
 * Whether this analysis actually retrieved customer-specific Apty Studio
 * selector configuration (Ignore Selector / Partial Selector / Attribute
 * Priority) or fell back to a built-in profile — spec section 8: never
 * claim Studio was consulted unless real evidence was retrieved. There is
 * currently no real integration channel anywhere in this codebase that CAN
 * retrieve a customer's live Apty Studio configuration (see
 * `docs/development/des-engine.md`'s Studio/Client forensics), so `source`
 * is always `"default"` today. `selectionProfile` says which built-in
 * configuration selected the elements (D-DR2): `apty-default`, what the
 * 5.x player does with nothing configured, or `assumed-configured`, the
 * Agent's idealised audit profile.
 */
export interface SelectorConfigurationEvidence {
  source: "default" | "customer";
  selectionProfile: SelectionProfile;
  /** The configuration's name: `apty-5x-defaults`, or the Agent's audit profile (`health-audit-profile.ts` in `@apty/dom-snapshot`). */
  profile: string;
  detail: string;
}

const SELECTOR_CONFIGURATIONS: Record<
  SelectionProfile,
  SelectorConfigurationEvidence
> = {
  "apty-default": {
    source: "default",
    selectionProfile: "apty-default",
    profile: "apty-5x-defaults",
    detail:
      "Customer-specific Apty selector configuration is unavailable in this session. Analysis uses what the Apty 5.x player does with nothing configured: its default Ignore Selector rules and attribute priority (id, class, href, src). Input values and secret-shaped attributes are never used, for privacy.",
  },
  "assumed-configured": {
    source: "default",
    selectionProfile: "assumed-configured",
    profile: AUDIT_PROFILE_NAME,
    detail:
      "Customer-specific Apty selector configuration is unavailable in this session. Analysis assumes a configured application: Apty's default element selection (Ignore Selector / Partial Selector / Attribute Priority defaults) with the Agent's audit profile layered on through the same hooks: Angular build-numbered and version attributes ignored, generated ids ignored or matched on their stable part, and state, browser, theme and build classes left out of class matching.",
  },
};

/** The evidence for `profile`; a snapshot or result from before profiles was scored `assumed-configured`. */
function selectorConfigurationFor(
  profile: SelectionProfile | undefined,
): SelectorConfigurationEvidence {
  return SELECTOR_CONFIGURATIONS[profile ?? LEGACY_SELECTION_PROFILE];
}

export const DEFAULT_SELECTOR_CONFIGURATION: SelectorConfigurationEvidence =
  selectorConfigurationFor(DEFAULT_SELECTION_PROFILE);

/**
 * Which scoring kernels produced a result. `legacy-b10` is the legacy score
 * after B10 changed the selection profile, which shifts every score;
 * a stored result without the field is `legacy`. Scores of different
 * models are never compared, and no uplift is shown across them.
 */
export type LegacyScoreModel = "legacy" | "legacy-b10";

export const CURRENT_LEGACY_SCORE_MODEL: LegacyScoreModel = "legacy-b10";

export function scoreModelOf(result: {
  scoreModel?: LegacyScoreModel;
}): LegacyScoreModel {
  return result.scoreModel ?? "legacy";
}

/** @internal */
export function scoresComparable(
  a: { scoreModel?: LegacyScoreModel },
  b: { scoreModel?: LegacyScoreModel },
): boolean {
  return scoreModelOf(a) === scoreModelOf(b);
}

/**
 * `current.score - previous.score`, or null when either has no score or they come from different score models.
 * @internal
 */
export function scoreDelta(
  current: { scoreModel?: LegacyScoreModel; score: number | null },
  previous: { scoreModel?: LegacyScoreModel; score: number | null },
): number | null {
  if (!scoresComparable(current, previous)) return null;
  if (current.score === null || previous.score === null) return null;
  return current.score - previous.score;
}

/**
 * The single gate between "how much real evidence do we have" and "is a
 * numeric score meaningful". `totalAnalyzed === 0` MUST NOT be scored as
 * healthy just because every per-metric percentage's zero-denominator
 * default happens to be 100 — that default is a reasonable choice WITHIN a
 * metric that already has other real evidence, never a substitute for
 * evidence that never existed.
 */
export function determineEvidenceState(
  totalAnalyzed: number,
  frames: FrameAccessibilitySummary,
): EvidenceState {
  if (frames.framesAccessible === 0) return "FAILED";
  const incomplete = frames.framesFailed > 0 || frames.framesInaccessible > 0;
  if (totalAnalyzed > 0) {
    return incomplete ? "PARTIAL_EVIDENCE" : "HEALTHY_EVIDENCE";
  }
  return incomplete ? "INACCESSIBLE" : "NO_EVIDENCE";
}

export function isScoreMeaningful(evidenceState: EvidenceState): boolean {
  return (
    evidenceState === "HEALTHY_EVIDENCE" || evidenceState === "PARTIAL_EVIDENCE"
  );
}

export interface DomHealthMetricDetails {
  automaticSelection: {
    totalAnalyzed: number;
    directSuccess: number;
    recoveredByIgnore: number;
    recoveredByPartial: number;
    recoveredByContext: number;
    /** % resolved WITHOUT any recovery strategy — the strongest signal (spec section 9). */
    directSuccessRate: number;
    /** % resolved only via ignore/partial/contextual recovery — working, but only because recovery compensated. */
    recoveredSuccessRate: number;
    /** % not resolved by any simulated automatic strategy at all. */
    manualDependencyRate: number;
  };
  selectorStability: {
    trackedFromPrevious: number;
    directStable: number;
    recoveredStable: number;
    positionalStable: number;
    wrongTarget: number;
    notResolved: number;
    detached: number;
    new: number;
  };
  recoveryEfficacy: {
    neededRecovery: number;
    recovered: number;
  };
  selectorComplexity: {
    totalAnalyzed: number;
    deepTraversalCount: number;
    positionalCount: number;
  };
  ambiguityRisk: {
    totalAnalyzed: number;
    ambiguous: number;
    wrongTarget: number;
  };
  hitTestTargetability: {
    tested: number;
    fullyTargetable: number;
    partiallyTargetable: number;
    /** Hidden when sampled, by its own style or a hidden container (a closed menu, an inactive tab): left out of the metric, since nothing should click them until they are shown. */
    hidden: number;
    /** Visible elements that failed: covered, zero-size, or outside the viewport. */
    notTargetable: number;
  };
  domVolatility: {
    maxRelativeElementCountDelta: number;
    snapshotsCompared: number;
    /** Frames that answered in some round but not this one (round counts from 1); left out of the delta. Absent on application results and results from before B8. */
    framesMissingInRound?: FrameMissingInRound[];
  };
  accessibilitySignal: {
    totalInteractive: number;
    missingAccessibleName: number;
  };
}

export interface DomHealthRisk {
  id: string;
  severity: "high" | "medium" | "low";
  title: string;
  evidence: string;
}

export interface DomHealthRecommendation {
  id: string;
  title: string;
  detail: string;
  /** The Apty Studio concept this recommendation relates to, when the evidence genuinely supports naming one — never guessed, and never a claim that Studio was consulted (this analyzer is standalone). */
  relatedStudioConcept?: string;
}

export interface DomHealthAuditResult {
  auditId: string;
  timestamp: number;
  url: string;
  pageTitle: string;
  /** Null exactly when `evidenceState` is not `HEALTHY_EVIDENCE`/`PARTIAL_EVIDENCE` — see `EvidenceState`. Never a fabricated number standing in for "we don't actually know". */
  score: number | null;
  grade: DomHealthGrade;
  confidence: DomHealthConfidence;
  /** Evidence completeness this score (or lack of one) is actually built on — always present, always checked before `score` is treated as a health signal. */
  evidenceState: EvidenceState;
  frameAccessibility: FrameAccessibilitySummary;
  /** Every frame of the last capture: stable key, role and status (`frame-identity.ts`). */
  frames: FrameInventoryEntry[];
  /** Why `confidence` was capped below what the evidence volume alone would give; empty when it was not. */
  confidenceCaps: string[];
  /** `confidenceCaps` with each cap's level, so an application audit can carry it up; absent on results stored before B7. */
  confidenceCapDetails?: ConfidenceCap[];
  /** Overlays and injected UI left out of the audit, per matcher. */
  excludedRoots: ExcludedRootSummary[];
  duplicateIds: DuplicateIdStats;
  /** Virtualized lists found (WP B4); their unrendered rows are not in any count. */
  virtualized: VirtualizedListSummary;
  /** Timings and budget of the last collection round (slowest frame); `auditMs` is the whole audit's wall time, set by `dom-health.ts`. */
  performance: CollectorPerformance & { auditMs?: number };
  /** Always "page" today — this orchestrator audits one page per run. Never labeled "application" without real multi-page coverage (spec section 54). */
  scope: "page";
  /** Human-readable companion to `scope`, so a caller never has to invent its own scope wording — always "CURRENT_PAGE" here, paired with "APPLICATION" on `ApplicationAuditResult` (spec sections 1/18). A result with this scope is never described as "application health". */
  scopeLabel: "CURRENT_PAGE";
  /** Whether real customer-specific Apty Studio configuration was used (spec section 8; never today), and which selection profile selected the elements — see `SelectorConfigurationEvidence`. */
  selectorConfiguration: SelectorConfigurationEvidence;
  /** The scoring kernels that produced `score`; see `LegacyScoreModel`. */
  scoreModel: LegacyScoreModel;
  /** Bounded sample of real Apty-style paths captured THIS audit, for a caller (`application-audit.ts`) to replay against a different discovered application state — see `ElementPathSample`'s doc comment. Not rendered directly by the page-level UI. */
  elementPathSamples: ElementPathSample[];
  coverage: {
    snapshotsCompared: number;
    elementsAnalyzed: number;
    interactiveElementsInPage: number;
    /** Whether the runaway-safety element ceiling was hit on the current snapshot (spec section 6) — never silently absorbed into the score. */
    analysis: AnalysisCoverage;
  };
  /** % of analyzed elements that could not be reliably resolved by any simulated automatic strategy (positional-only, ambiguous, wrong-target, or unresolved). */
  manualSelectorDependency: number;
  metrics: DomHealthMetrics;
  metricDetails: DomHealthMetricDetails;
  summary: string;
  strengths: string[];
  risks: DomHealthRisk[];
  recommendations: DomHealthRecommendation[];
  /** Bounded, most-interesting-first sample for the element-level drill-down table (spec section 42) — not every analyzed element. Each carries its evidence in DES terms. */
  elementSamples: Array<
    ElementSelectorReport & { explanation: ElementExplanation }
  >;
  /** Every analyzed element counted by DES step, dynamic value left out and hit-test failure reason. */
  desEvidence: DesEvidence;
  methodology: string[];
  iframes: DomHealthIframeInfo;
  shadowDom: DomHealthShadowDomInfo;
  zIndex: DomHealthZIndexInfo;
  metadata: {
    elementsAnalyzed: number;
    interactiveElementsAnalyzed: number;
    iframeCount: number;
    shadowRootCount: number;
    snapshotsCompared: number;
  };
}

// ---------------------------------------------------------------------------
// Weights and grading
// ---------------------------------------------------------------------------

/**
 * Sums to 1 — kept explicit per component so the score is reproducible and
 * reviewable, not a black box (spec section 26).
 *
 * `automaticSelection` + `selectorStability` together carry over half the
 * weight, and `ambiguityRisk` (which folds in same-snapshot wrong-target
 * candidates) is weighted above the presentation-layer signals
 * (`hitTestTargetability`/`domVolatility`/`accessibilitySignal`) —
 * deliberately, so that real selector-resolution/cross-state-stability/
 * wrong-target evidence dominates the headline score, and a page that
 * resolves perfectly today but is barely findable across application
 * states (or worse, resolves to the WRONG element) can never be diluted
 * back up to "excellent" just because everything ELSE about it (hit
 * testing, DOM volatility, accessible names) happens to be clean (spec
 * section 13/36 Case C).
 */
export const WEIGHTS: DomHealthMetrics = {
  automaticSelection: 0.3,
  selectorStability: 0.3,
  recoveryEfficacy: 0.08,
  selectorComplexity: 0.08,
  ambiguityRisk: 0.12,
  hitTestTargetability: 0.06,
  domVolatility: 0.04,
  accessibilitySignal: 0.02,
};

const GRADE_THRESHOLDS: Array<{ min: number; grade: DomHealthGrade }> = [
  { min: 90, grade: "EXCELLENT" },
  { min: 80, grade: "GOOD" },
  { min: 70, grade: "FAIR" },
  { min: 50, grade: "NEEDS_ATTENTION" },
  { min: 0, grade: "HIGH_RISK" },
];

export function gradeForScore(score: number): DomHealthGrade {
  for (const { min, grade } of GRADE_THRESHOLDS) {
    if (score >= min) return grade;
  }
  return "HIGH_RISK";
}

export function pct(numerator: number, denominator: number): number {
  if (denominator <= 0) return 100;
  return Math.round((numerator / denominator) * 100);
}

// ---------------------------------------------------------------------------
// Individual metrics — every one reads only pre-verified evidence already
// present on the snapshot; none re-derives anything from raw attributes.
// ---------------------------------------------------------------------------

/**
 * Each `score*` kernel below takes only the plain aggregate counts it
 * needs (never a whole snapshot) so the exact same math can be reused for
 * a single page (`compute*`, fed from one snapshot) and for a real,
 * element-weighted application-level rollup (`application-scoring.ts`,
 * fed from raw counts SUMMED across every successfully-audited page) —
 * never a blind average of per-page percentages (spec section 26).
 */
export function scoreAutomaticSelection(agg: {
  totalAnalyzed: number;
  directSuccess: number;
  recoveredByIgnore: number;
  recoveredByPartial: number;
  recoveredByContext: number;
}) {
  const recovered =
    agg.recoveredByIgnore + agg.recoveredByPartial + agg.recoveredByContext;
  const resolved = agg.directSuccess + recovered;
  return {
    // The headline score deliberately still counts a recovered resolution
    // as automatic success (spec: "do not remove these outcomes") — but
    // `detail` below breaks direct vs. recovered vs. manual out explicitly,
    // so a consumer can tell whether selectors are naturally stable or
    // only working because recovery logic is compensating (spec section 9).
    score: pct(resolved, agg.totalAnalyzed),
    detail: {
      totalAnalyzed: agg.totalAnalyzed,
      directSuccess: agg.directSuccess,
      recoveredByIgnore: agg.recoveredByIgnore,
      recoveredByPartial: agg.recoveredByPartial,
      recoveredByContext: agg.recoveredByContext,
      /** % of analyzed elements resolved WITHOUT any recovery strategy — the strongest signal. */
      directSuccessRate: pct(agg.directSuccess, agg.totalAnalyzed),
      /** % of analyzed elements resolved only via ignore/partial/contextual recovery — working, but only because recovery logic compensated. */
      recoveredSuccessRate: pct(recovered, agg.totalAnalyzed),
      /** % of analyzed elements NOT resolved by any simulated automatic strategy — positional/ambiguous/wrong-target/unresolved/inaccessible. */
      manualDependencyRate: pct(
        Math.max(0, agg.totalAnalyzed - resolved),
        agg.totalAnalyzed,
      ),
    },
  };
}

function computeAutomaticSelection(current: DomHealthSnapshot) {
  return scoreAutomaticSelection(current.selectorAnalysis);
}

export function scoreSelectorStability(agg: {
  trackedFromPrevious: number;
  directStable: number;
  recoveredStable: number;
  positionalStable: number;
  wrongTarget: number;
  notResolved: number;
  detached: number;
  new: number;
}) {
  // No prior snapshot to compare against yet — genuinely unknown, not a
  // free pass. Scored neutrally (60) rather than 100, and confidence
  // reflects the missing evidence (see computeConfidence).
  if (agg.trackedFromPrevious === 0) {
    return { score: 60, detail: { ...agg } };
  }
  // Positional-only stability is real evidence (the stored selector DID
  // find the correct element, by position), but it is
  // never worth the same credit as an attribute-anchored match — a
  // positional match survives only because nothing nearby shifted order
  // either, a much thinner guarantee (spec section 4: never treat a
  // positional-only match as equivalent to a stable attribute match).
  // `wrongTarget`/`notResolved`/`detached` earn zero credit — a broken or
  // wrong-target selector is always a failure here, never folded away.
  const weightedFound =
    agg.directStable + agg.recoveredStable + agg.positionalStable * 0.5;
  const score = Math.min(
    100,
    Math.round((weightedFound / agg.trackedFromPrevious) * 100),
  );
  return { score, detail: { ...agg } };
}

function computeSelectorStability(current: DomHealthSnapshot) {
  const {
    trackedFromPrevious,
    directStable,
    recoveredStable,
    positionalStable,
    wrongTarget,
    notResolved,
    detached,
    new: newCount,
  } = current.stability;
  return scoreSelectorStability({
    trackedFromPrevious,
    directStable,
    recoveredStable,
    positionalStable,
    wrongTarget,
    notResolved,
    detached,
    new: newCount,
  });
}

export function scoreRecoveryEfficacy(agg: {
  totalAnalyzed: number;
  directSuccess: number;
  recoveredByIgnore: number;
  recoveredByPartial: number;
  recoveredByContext: number;
}) {
  const neededRecovery = agg.totalAnalyzed - agg.directSuccess;
  const recovered =
    agg.recoveredByIgnore + agg.recoveredByPartial + agg.recoveredByContext;
  return {
    score: pct(recovered, neededRecovery),
    detail: {
      neededRecovery: Math.max(0, neededRecovery),
      recovered,
    },
  };
}

function computeRecoveryEfficacy(current: DomHealthSnapshot) {
  return scoreRecoveryEfficacy(current.selectorAnalysis);
}

export function scoreSelectorComplexity(agg: {
  totalAnalyzed: number;
  deepTraversalCount: number;
  positionalCount: number;
}) {
  if (agg.totalAnalyzed === 0) {
    return { score: 100, detail: { ...agg } };
  }
  const penalty = Math.min(
    100,
    Math.round(
      ((agg.deepTraversalCount * 1.5 + agg.positionalCount) /
        agg.totalAnalyzed) *
        100,
    ),
  );
  return { score: 100 - penalty, detail: { ...agg } };
}

function computeSelectorComplexity(current: DomHealthSnapshot) {
  return scoreSelectorComplexity({
    totalAnalyzed: current.selectorAnalysis.totalAnalyzed,
    deepTraversalCount: current.ancestorTraversal.deepTraversalCount,
    positionalCount: current.positionalDependency.positionalCount,
  });
}

export function scoreAmbiguityRisk(agg: {
  totalAnalyzed: number;
  ambiguous: number;
  wrongTarget: number;
}) {
  if (agg.totalAnalyzed === 0) {
    return { score: 100, detail: { ...agg } };
  }
  // Wrong-target candidates are weighted more heavily than mere ambiguity —
  // spec section 31 treats "unique but wrong" as more severe than "not unique".
  const penalty = Math.min(
    100,
    Math.round(
      ((agg.ambiguous + agg.wrongTarget * 1.5) / agg.totalAnalyzed) * 100,
    ),
  );
  return { score: 100 - penalty, detail: { ...agg } };
}

function computeAmbiguityRisk(current: DomHealthSnapshot) {
  const { totalAnalyzed, ambiguous, wrongTarget } = current.selectorAnalysis;
  return scoreAmbiguityRisk({ totalAnalyzed, ambiguous, wrongTarget });
}

function hiddenNote(hidden: number): string {
  return hidden > 0
    ? ` ${hidden} element(s) hidden when sampled (closed menus, inactive tabs) are not counted.`
    : "";
}

/** The risk for ids shared by more than one element, or null when every id is unique in its root. */
export function duplicateIdsRisk(
  duplicateIds: Omit<DuplicateIdStats, "sampleValues">,
): DomHealthRisk | null {
  if (duplicateIds.valuesDuplicatedWithinARoot === 0) return null;
  return {
    id: "duplicate-ids",
    severity: "medium",
    title: "Ids shared by more than one element",
    evidence: `${duplicateIds.valuesDuplicatedWithinARoot} id value(s) are used by more than one element in the same document or shadow root (${duplicateIds.valuesDuplicatedPageWide} across the page, shadow roots included), on ${duplicateIds.elementsWithDuplicatedId} element(s). An id selector cannot single those elements out, so the audit did not select them by id.`,
  };
}

/**
 * The risk for frames Studio could only tell apart by position or by
 * their `src`, or null. Apty stores one such selector per frame level
 * (`iframesPath`) and asks each frame at playback whether it matches.
 */
export function frameSelectorsRisk(
  selectors: FrameSelectorStats | undefined,
): DomHealthRisk | null {
  if (!selectors || (selectors.positional === 0 && selectors.onSrc === 0)) {
    return null;
  }
  const parts = [
    selectors.positional
      ? `${selectors.positional} only by position (a frame added or removed before it makes the selector match another frame)`
      : null,
    selectors.onSrc
      ? `${selectors.onSrc} by its src (a per-session value in the URL breaks it)`
      : null,
  ].filter(Boolean);
  return {
    id: "frame-selectors",
    severity: selectors.positional ? "medium" : "low",
    title: "Frames identified by position or URL",
    evidence: `Of ${selectors.analyzed} frame(s), Apty's frame selector identifies ${parts.join(" and ")}. Give each frame a stable id or name, add a Partial Selector rule for src, or set the application to identify frames by tag alone.`,
  };
}

/**
 * Share of VISIBLE tested elements that a click can reach. An element
 * hidden when sampled (a closed menu, an inactive tab) is left out: in the
 * Infor LN bundle 75 of 131 failures were hidden and only 6 were covered.
 */
export function scoreHitTestTargetability(agg: {
  tested: number;
  fullyTargetable: number;
  partiallyTargetable: number;
  hidden?: number;
}) {
  const hidden = agg.hidden ?? 0;
  const visible = Math.max(0, agg.tested - hidden);
  const reachable = agg.fullyTargetable + agg.partiallyTargetable;
  return {
    score: pct(reachable, visible),
    detail: {
      tested: agg.tested,
      fullyTargetable: agg.fullyTargetable,
      partiallyTargetable: agg.partiallyTargetable,
      hidden,
      notTargetable: Math.max(0, visible - reachable),
    },
  };
}

function computeHitTestTargetability(current: DomHealthSnapshot) {
  const { tested, fullyTargetable, partiallyTargetable, hidden } =
    current.hitTesting;
  return scoreHitTestTargetability({
    tested,
    fullyTargetable,
    partiallyTargetable,
    hidden,
  });
}

export interface FrameMissingInRound {
  round: number;
  frameKey: string;
}

/** Element counts per frame key when every round was merged from frames; otherwise one page-wide count. */
function elementCountsPerRound(
  snapshots: DomHealthSnapshot[],
): Map<string, number>[] {
  const perFrame = snapshots.every((s) => s.elementCountsByFrame);
  return snapshots.map(
    (s) =>
      new Map(
        perFrame
          ? Object.entries(s.elementCountsByFrame!)
          : [["", s.counts.totalElements]],
      ),
  );
}

/**
 * A frame that did not answer in one round is not a DOM change: the delta
 * is summed per frame present in both rounds, and the missing frame is
 * reported instead.
 */
function computeDomVolatility(snapshots: DomHealthSnapshot[]) {
  const rounds = elementCountsPerRound(snapshots);
  const allFrames = [...new Set(rounds.flatMap((r) => [...r.keys()]))];
  const framesMissingInRound = rounds.flatMap((counts, i) =>
    allFrames
      .filter((frameKey) => !counts.has(frameKey))
      .map((frameKey) => ({ round: i + 1, frameKey })),
  );
  let maxRelativeDelta = 0;
  for (let i = 1; i < rounds.length; i++) {
    const curr = rounds[i]!;
    let prevTotal = 0;
    let delta = 0;
    for (const [frameKey, prevCount] of rounds[i - 1]!) {
      const currCount = curr.get(frameKey);
      if (currCount === undefined) continue;
      prevTotal += prevCount;
      delta += Math.abs(currCount - prevCount);
    }
    if (prevTotal === 0) continue;
    const relativeDelta = delta / prevTotal;
    if (relativeDelta > maxRelativeDelta) maxRelativeDelta = relativeDelta;
  }
  const penalty = Math.min(100, Math.round(maxRelativeDelta * 100 * 1.5));
  return {
    score: 100 - penalty,
    detail: {
      maxRelativeElementCountDelta: Number(maxRelativeDelta.toFixed(3)),
      snapshotsCompared: snapshots.length,
      framesMissingInRound,
    },
  };
}

export function scoreAccessibilitySignal(agg: {
  totalInteractive: number;
  missingAccessibleName: number;
}) {
  return {
    score: pct(
      agg.totalInteractive - agg.missingAccessibleName,
      agg.totalInteractive,
    ),
    detail: { ...agg },
  };
}

function computeAccessibilitySignal(current: DomHealthSnapshot) {
  return scoreAccessibilitySignal(current.accessibility);
}

// ---------------------------------------------------------------------------
// Confidence (spec section 32) — separate from the score itself.
// ---------------------------------------------------------------------------

function computeConfidence(
  current: DomHealthSnapshot,
  snapshotsCompared: number,
): DomHealthConfidence {
  const { totalAnalyzed } = current.selectorAnalysis;
  const universe = current.elementUniverse;
  const inaccessibleShare =
    universe.totalElements === 0
      ? 0
      : universe.inaccessibleElements / universe.totalElements;

  if (totalAnalyzed === 0) return "LOW";
  if (
    totalAnalyzed >= 30 &&
    snapshotsCompared >= 3 &&
    current.stability.trackedFromPrevious > 0 &&
    inaccessibleShare < 0.1
  ) {
    return "HIGH";
  }
  if (totalAnalyzed >= 10 && snapshotsCompared >= 2) return "MEDIUM";
  return "LOW";
}

// ---------------------------------------------------------------------------
// Manual selector dependency (spec section 30)
// ---------------------------------------------------------------------------

function computeManualSelectorDependency(current: DomHealthSnapshot): number {
  const { totalAnalyzed, positionalOnly, ambiguous, wrongTarget, notResolved } =
    current.selectorAnalysis;
  return pct(
    positionalOnly + ambiguous + wrongTarget + notResolved,
    totalAnalyzed,
  );
}

// ---------------------------------------------------------------------------
// Strengths, risks, recommendations — every claim maps to a real number.
// ---------------------------------------------------------------------------

export function buildStrengths(
  metrics: DomHealthMetrics,
  details: DomHealthMetricDetails,
): string[] {
  const strengths: string[] = [];
  const { automaticSelection, hitTestTargetability } = details;

  if (
    metrics.automaticSelection >= 80 &&
    automaticSelection.totalAnalyzed > 0
  ) {
    strengths.push(
      `${metrics.automaticSelection}% of analyzed elements (${automaticSelection.directSuccess + automaticSelection.recoveredByIgnore + automaticSelection.recoveredByPartial + automaticSelection.recoveredByContext}/${automaticSelection.totalAnalyzed}) can be resolved to a unique, correct element automatically.`,
    );
  }
  if (
    metrics.selectorStability >= 80 &&
    details.selectorStability.trackedFromPrevious > 0
  ) {
    const foundCorrectly =
      details.selectorStability.directStable +
      details.selectorStability.recoveredStable +
      details.selectorStability.positionalStable;
    strengths.push(
      `${metrics.selectorStability}% of tracked selectors (${foundCorrectly}/${details.selectorStability.trackedFromPrevious} — ${details.selectorStability.directStable} directly, ${details.selectorStability.recoveredStable} as the one rendered match among several, ${details.selectorStability.positionalStable} positionally) resolved correctly across states when replayed.`,
    );
  }
  if (metrics.hitTestTargetability >= 85 && hitTestTargetability.tested > 0) {
    strengths.push(
      `${metrics.hitTestTargetability}% of visible interactive elements (${hitTestTargetability.fullyTargetable + hitTestTargetability.partiallyTargetable}/${hitTestTargetability.tested - hitTestTargetability.hidden}) passed hit testing.`,
    );
  }
  if (metrics.ambiguityRisk >= 90 && details.ambiguityRisk.totalAnalyzed > 0) {
    strengths.push("Selector ambiguity and wrong-target risk are both low.");
  }
  return strengths;
}

export function buildRisks(
  metrics: DomHealthMetrics,
  details: DomHealthMetricDetails,
  manualSelectorDependency: number,
  analysisCoverage: AnalysisCoverage,
): DomHealthRisk[] {
  const risks: DomHealthRisk[] = [];

  if (analysisCoverage.capped) {
    risks.push({
      id: "analysis-coverage-capped",
      severity: "medium",
      title: "Not every interactive element on this page was analyzed",
      evidence:
        analysisCoverage.capReason ??
        `${analysisCoverage.candidatesAnalyzed} of ${analysisCoverage.candidatesFound} interactive elements were analyzed.`,
    });
  }

  if (metrics.automaticSelection < 70) {
    const unresolved =
      details.automaticSelection.totalAnalyzed -
      (details.automaticSelection.directSuccess +
        details.automaticSelection.recoveredByIgnore +
        details.automaticSelection.recoveredByPartial +
        details.automaticSelection.recoveredByContext);
    risks.push({
      id: "low-automatic-selection",
      severity: metrics.automaticSelection < 50 ? "high" : "medium",
      title: "Many elements cannot be automatically resolved",
      evidence: `${unresolved} of ${details.automaticSelection.totalAnalyzed} analyzed elements could not be resolved to a unique, correct element by any simulated automatic strategy.`,
    });
  }

  if (
    metrics.selectorStability < 70 &&
    details.selectorStability.trackedFromPrevious > 0
  ) {
    const broken =
      details.selectorStability.wrongTarget +
      details.selectorStability.notResolved;
    risks.push({
      id: "selector-volatility",
      severity: metrics.selectorStability < 50 ? "high" : "medium",
      title: "Selector volatility detected across states",
      evidence: `${broken} of ${details.selectorStability.trackedFromPrevious} previously-captured element paths broke (${details.selectorStability.wrongTarget} resolved to the wrong element, ${details.selectorStability.notResolved} resolved to nothing) when replayed against a later state; ${details.selectorStability.detached} elements were no longer present at all.`,
    });
  }

  if (metrics.ambiguityRisk < 85 && details.ambiguityRisk.totalAnalyzed > 0) {
    risks.push({
      id: "ambiguous-or-wrong-target",
      severity: details.ambiguityRisk.wrongTarget > 0 ? "high" : "medium",
      title: "Ambiguous or wrong-target selector candidates found",
      evidence: `${details.ambiguityRisk.ambiguous} element(s) only produced candidates matching multiple elements, and ${details.ambiguityRisk.wrongTarget} produced a candidate that uniquely resolved to the wrong element.`,
    });
  }

  if (metrics.selectorComplexity < 70) {
    risks.push({
      id: "selector-complexity",
      severity: metrics.selectorComplexity < 50 ? "medium" : "low",
      title: "Significant reliance on deep ancestor traversal or position",
      evidence: `${details.selectorComplexity.deepTraversalCount} element(s) required climbing 2+ ancestor levels, and ${details.selectorComplexity.positionalCount} could only be resolved with a positional (nth-of-type) selector.`,
    });
  }

  if (
    metrics.hitTestTargetability < 85 &&
    details.hitTestTargetability.tested > 0
  ) {
    risks.push({
      id: "hit-test-failures",
      severity: metrics.hitTestTargetability < 60 ? "high" : "medium",
      title: "Some interactive elements fail hit testing",
      evidence: `${details.hitTestTargetability.notTargetable} of ${details.hitTestTargetability.tested - details.hitTestTargetability.hidden} visible tested elements were covered, zero-size, or outside the viewport at the sampled points.${hiddenNote(details.hitTestTargetability.hidden)}`,
    });
  }

  if (metrics.domVolatility < 70) {
    risks.push({
      id: "dom-volatility",
      severity: metrics.domVolatility < 40 ? "high" : "medium",
      title: "High structural DOM volatility",
      evidence: `Total element count changed by up to ${Math.round(details.domVolatility.maxRelativeElementCountDelta * 100)}% between consecutive snapshots.`,
    });
  }

  if (manualSelectorDependency > 15) {
    risks.push({
      id: "manual-selector-dependency",
      severity: manualSelectorDependency > 30 ? "high" : "medium",
      title: "Meaningful manual selector dependency",
      evidence: `${manualSelectorDependency}% of analyzed elements were not reliably resolved by any simulated automatic strategy and would likely need manual CSS/XPath configuration.`,
    });
  }

  return risks;
}

export function buildRecommendations(
  metrics: DomHealthMetrics,
  details: DomHealthMetricDetails,
): DomHealthRecommendation[] {
  const recommendations: DomHealthRecommendation[] = [];

  if (metrics.automaticSelection < 80) {
    recommendations.push({
      id: "attribute-priority",
      title:
        "Introduce stable, application-specific attributes on frequently targeted controls",
      detail: `${details.automaticSelection.totalAnalyzed - details.automaticSelection.directSuccess} of ${details.automaticSelection.totalAnalyzed} analyzed elements needed a recovery strategy or failed to resolve. Adding a stable data attribute (e.g. a test id) to the elements users actually interact with removes the need for ignore/partial/contextual recovery.`,
      relatedStudioConcept: "Attribute Priority",
    });
  }

  const brokenAcrossStates =
    details.selectorStability.wrongTarget +
    details.selectorStability.notResolved;
  if (brokenAcrossStates > 0) {
    recommendations.push({
      id: "reduce-generated-id-reliance",
      title: "Reduce reliance on generated ids/classes",
      detail: `${brokenAcrossStates} previously-captured element path(s) broke when replayed against a later state. Prefer stable semantic or application-specific attributes over framework-generated ids/classes for elements users are guided to.`,
      relatedStudioConcept: "Ignore Selector",
    });
  }

  if (details.selectorComplexity.positionalCount > 0) {
    recommendations.push({
      id: "reduce-positional-dependency",
      title: "Reduce positional selector dependency",
      detail: `${details.selectorComplexity.positionalCount} element(s) could only be targeted by DOM position (nth-of-type). Review these repeated controls for an attribute that could distinguish them directly.`,
      relatedStudioConcept: "Partial Selector",
    });
  }

  if (details.hitTestTargetability.notTargetable > 0) {
    recommendations.push({
      id: "investigate-hit-test-failures",
      title: "Investigate elements failing hit testing",
      detail: `${details.hitTestTargetability.notTargetable} visible interactive element(s) were covered, zero-size, or outside the viewport during testing. Even a uniquely-resolvable element is not usable if nothing can click it.`,
    });
  }

  if (details.accessibilitySignal.missingAccessibleName > 0) {
    recommendations.push({
      id: "improve-accessible-names",
      title: "Add accessible names to interactive controls",
      detail: `${details.accessibilitySignal.missingAccessibleName} of ${details.accessibilitySignal.totalInteractive} interactive elements lack an accessible name. Beyond accessibility, a stable label/aria-label is also a reliable targeting signal.`,
    });
  }

  return recommendations;
}

// ---------------------------------------------------------------------------
// Evidence-driven summary (spec section 28) — every sentence maps to a real number.
// ---------------------------------------------------------------------------

function buildSummary(
  score: number | null,
  metrics: DomHealthMetrics,
  details: DomHealthMetricDetails,
  manualSelectorDependency: number,
  evidenceState: EvidenceState = "HEALTHY_EVIDENCE",
): string {
  const total = details.automaticSelection.totalAnalyzed;
  if (evidenceState === "FAILED") {
    return "This page could not be inspected at all — no frame responded, so there is no evidence to score.";
  }
  if (evidenceState === "INACCESSIBLE") {
    return "No interactive elements were found, and at least one frame could not be inspected — this page's readiness cannot be honestly assessed from what was actually seen.";
  }
  if (total === 0) {
    return "No interactive elements were found to analyze on this page.";
  }
  if (score === null) {
    return "Evidence was incomplete — see risks for what could not be inspected.";
  }
  const resolved =
    details.automaticSelection.directSuccess +
    details.automaticSelection.recoveredByIgnore +
    details.automaticSelection.recoveredByPartial +
    details.automaticSelection.recoveredByContext;

  const clauses: string[] = [
    `${resolved} of ${total} analyzed elements were resolved to the intended element by a simulated automatic strategy`,
  ];
  if (details.selectorStability.trackedFromPrevious > 0) {
    clauses.push(
      `${metrics.selectorStability}% of tracked selectors stayed stable across snapshots`,
    );
  }
  if (details.ambiguityRisk.ambiguous + details.ambiguityRisk.wrongTarget > 0) {
    clauses.push(
      `${details.ambiguityRisk.ambiguous} produced ambiguous candidates and ${details.ambiguityRisk.wrongTarget} produced a wrong-target candidate`,
    );
  }
  if (manualSelectorDependency > 0) {
    clauses.push(
      `an estimated ${manualSelectorDependency}% would likely require manual selector configuration`,
    );
  }

  return `The score is ${score}/100 because ${clauses.join("; ")}.`;
}

export const METHODOLOGY: string[] = [
  "Collect a DOM snapshot in-page, classifying every element into an interactive/structural/decorative/hidden/inaccessible/iframe/shadow-DOM population.",
  "For each interactive element, generate the selector Apty Studio would store, with Apty's own algorithm: from the element up, the first level unique on the page ends the selector, and each level below it is made unique within its parent by attributes in Attribute Priority order, the tag, a descendant, or its position; the optimizer then drops what is not needed.",
  "Apply Apty's default ignore rules and Attribute Priority, with the Agent's audit profile layered on through the same hooks.",
  "Look the selector up as the Apty player does: open each shadow host in turn, query the selector and take the first rendered match, else the first match. The element it returns must be the intended target.",
  "Classify how the selector identifies the element: one attribute or the tag, several attributes combined, a partial selector, an ancestor or descendant, or position.",
  "On every later snapshot and application state, replay the selector stored earlier the same way and check, by logical fingerprint, that it still finds the same control.",
  "Run Apty's 9-point hit test (the centres of a 3x3 grid, 6 of 9 points to pass, anything inside the element's parent counting as the element) to measure whether the element can be clicked where it sits.",
  "Aggregate iframe/Shadow DOM accessibility and DOM structural volatility across snapshots.",
  "Weight the verified aggregates (never raw attribute counts) into a single reproducible score, and derive a confidence level from sample size, snapshot count, and DOM accessibility coverage.",
];

// ---------------------------------------------------------------------------
// Public entry point
// ---------------------------------------------------------------------------

/**
 * Build the DOM Health audit result from every snapshot taken during one
 * audit run (2-3 snapshots — see `dom-health.ts`), in chronological order.
 * The last snapshot's per-element evidence already reflects the full
 * cross-snapshot history (stability, dynamic-attribute observation) via the
 * collector's internal element registry; earlier snapshots are only used
 * here for the coarse structural DOM-volatility signal.
 */
export function buildDomHealthAuditResult(
  snapshots: DomHealthSnapshot[],
  auditId: string,
  frameAccessibility: FrameAccessibilitySummary = DEFAULT_FRAME_ACCESSIBILITY,
  frames: FrameInventoryEntry[] = [],
): DomHealthAuditResult {
  if (snapshots.length === 0) {
    throw new Error("buildDomHealthAuditResult requires at least one snapshot");
  }
  const current = snapshots[snapshots.length - 1]!;

  const automaticSelection = computeAutomaticSelection(current);
  const selectorStability = computeSelectorStability(current);
  const recoveryEfficacy = computeRecoveryEfficacy(current);
  const selectorComplexity = computeSelectorComplexity(current);
  const ambiguityRisk = computeAmbiguityRisk(current);
  const hitTestTargetability = computeHitTestTargetability(current);
  const domVolatility = computeDomVolatility(snapshots);
  const accessibilitySignal = computeAccessibilitySignal(current);

  const metrics: DomHealthMetrics = {
    automaticSelection: automaticSelection.score,
    selectorStability: selectorStability.score,
    recoveryEfficacy: recoveryEfficacy.score,
    selectorComplexity: selectorComplexity.score,
    ambiguityRisk: ambiguityRisk.score,
    hitTestTargetability: hitTestTargetability.score,
    domVolatility: domVolatility.score,
    accessibilitySignal: accessibilitySignal.score,
  };

  const evidenceState = determineEvidenceState(
    current.selectorAnalysis.totalAnalyzed,
    frameAccessibility,
  );
  const scoreIsMeaningful = isScoreMeaningful(evidenceState);

  const rawScore = (Object.keys(WEIGHTS) as DomHealthMetricKey[]).reduce(
    (sum, key) => sum + metrics[key] * WEIGHTS[key],
    0,
  );
  // 0 analyzed elements MUST NOT produce a healthy score (forensic audit
  // RC-3): every per-metric zero-denominator default above is a reasonable
  // "N/A" WITHIN that metric, but the composite is only ever a real number
  // when there is real evidence behind it.
  const score = scoreIsMeaningful
    ? Math.round(Math.min(100, Math.max(0, rawScore)))
    : null;
  const grade = score === null ? "NOT_ASSESSED" : gradeForScore(score);
  const virtualizedCap = virtualizedListCap(current.virtualized);
  const caps = [
    ...frameConfidenceCaps(frameAccessibility, frames),
    ...(virtualizedCap ? [virtualizedCap] : []),
  ];
  const confidence = applyConfidenceCaps(
    evidenceState === "FAILED" ||
      evidenceState === "NO_EVIDENCE" ||
      evidenceState === "INACCESSIBLE"
      ? "LOW"
      : computeConfidence(current, snapshots.length),
    caps,
  );
  const manualSelectorDependency = computeManualSelectorDependency(current);

  const metricDetails: DomHealthMetricDetails = {
    automaticSelection: automaticSelection.detail,
    selectorStability: selectorStability.detail,
    recoveryEfficacy: recoveryEfficacy.detail,
    selectorComplexity: selectorComplexity.detail,
    ambiguityRisk: ambiguityRisk.detail,
    hitTestTargetability: hitTestTargetability.detail,
    domVolatility: domVolatility.detail,
    accessibilitySignal: accessibilitySignal.detail,
  };

  // Most-interesting-first sample for the drill-down table: anything that
  // didn't succeed directly comes first, direct successes fill the rest.
  const nonDirect = current.elementReports.filter(
    (r) => r.outcome !== "DIRECT_SUCCESS",
  );
  const direct = current.elementReports.filter(
    (r) => r.outcome === "DIRECT_SUCCESS",
  );
  const elementSamples = [...nonDirect, ...direct]
    .slice(0, 25)
    .map((report) => ({ ...report, explanation: explainElement(report) }));

  const risks = buildRisks(
    metrics,
    metricDetails,
    manualSelectorDependency,
    current.analysisCoverage,
  );
  const duplicateIds = current.duplicateIds ?? NO_DUPLICATE_IDS;
  const duplicateIdRisk = duplicateIdsRisk(duplicateIds);
  if (duplicateIdRisk) risks.push(duplicateIdRisk);
  const frameRisk = frameSelectorsRisk(current.iframes.selectors);
  if (frameRisk) risks.push(frameRisk);
  if (virtualizedCap) {
    risks.push({
      id: "virtualized-list-partial-coverage",
      severity: "medium",
      title: "Virtualized lists: only the rendered rows were audited",
      evidence: `${virtualizedCap.reason} Coverage is partial: scroll the list, or audit each screen of it, to see the rest.`,
    });
  }
  const failureReasonSuffix = frameAccessibility.sampleFailureReasons?.length
    ? ` Reason(s) reported: ${frameAccessibility.sampleFailureReasons.join("; ")}.`
    : "";

  if (evidenceState === "FAILED") {
    risks.unshift({
      id: "evidence-failed",
      severity: "high",
      title: "This page could not be inspected at all",
      evidence: `${frameAccessibility.framesTotal} frame(s) were found in this tab; none of them responded. There is no evidence behind this result — it is not a passing score.${failureReasonSuffix}`,
    });
  } else if (evidenceState === "INACCESSIBLE") {
    risks.unshift({
      id: "evidence-inaccessible",
      severity: "high",
      title: "No interactive elements found, and coverage is incomplete",
      evidence: `${frameAccessibility.framesAccessible} of ${frameAccessibility.framesTotal} frame(s) were inspected and found no interactive elements, but at least one frame could not be inspected — a genuinely empty page cannot be honestly claimed here.${failureReasonSuffix}`,
    });
  } else if (evidenceState === "PARTIAL_EVIDENCE") {
    risks.unshift({
      id: "evidence-partial",
      severity: "medium",
      title: "Not every frame in this page could be inspected",
      evidence: `${frameAccessibility.framesAccessible} of ${frameAccessibility.framesTotal} frame(s) responded. The score below reflects only what was actually inspected.${failureReasonSuffix}`,
    });
  }

  const blockedApplication = frames.filter(
    (f) => f.role === "application" && f.status !== "captured",
  );
  if (
    blockedApplication.length > 0 &&
    !frames.some((f) => f.role === "application" && f.status === "captured") &&
    frames.some((f) => f.status === "captured")
  ) {
    risks.unshift({
      id: "application-frame-not-inspected",
      severity: "high",
      title: "The application itself could not be inspected",
      evidence: `The application frame(s) ${blockedApplication.map((f) => `"${f.key}"`).join(", ")} did not respond; only the shell, navigation or shim frames around them were read. Nothing in this result describes the application.`,
    });
  }
  return {
    auditId,
    timestamp: current.collectedAt,
    url: current.url,
    pageTitle: current.title,
    score,
    grade,
    confidence,
    evidenceState,
    frameAccessibility,
    frames,
    confidenceCaps: caps.map((c) => c.reason),
    confidenceCapDetails: caps,
    excludedRoots: current.excludedRoots ?? [],
    duplicateIds,
    virtualized: current.virtualized ?? NO_VIRTUALIZED_LISTS,
    performance: current.performance ?? NO_PERFORMANCE,
    scope: "page",
    scopeLabel: "CURRENT_PAGE",
    selectorConfiguration: selectorConfigurationFor(current.selectionProfile),
    scoreModel: CURRENT_LEGACY_SCORE_MODEL,
    elementPathSamples: current.elementPathSamples,
    coverage: {
      snapshotsCompared: snapshots.length,
      elementsAnalyzed: current.selectorAnalysis.totalAnalyzed,
      interactiveElementsInPage: current.counts.interactiveElements,
      analysis: current.analysisCoverage,
    },
    manualSelectorDependency,
    metrics,
    metricDetails,
    summary: buildSummary(
      score,
      metrics,
      metricDetails,
      manualSelectorDependency,
      evidenceState,
    ),
    strengths: buildStrengths(metrics, metricDetails),
    risks,
    recommendations: buildRecommendations(metrics, metricDetails),
    elementSamples,
    desEvidence: desEvidenceFor(current),
    methodology: METHODOLOGY,
    iframes: current.iframes,
    shadowDom: current.shadowDom,
    zIndex: current.zIndex,
    metadata: {
      elementsAnalyzed: current.counts.totalElements,
      interactiveElementsAnalyzed: current.counts.interactiveElements,
      iframeCount: current.iframes.total,
      shadowRootCount: current.shadowDom.roots,
      snapshotsCompared: snapshots.length,
    },
  };
}
