import type {
  ConfidenceCap,
  DomHealthConfidence,
  EvidenceState,
} from "../dom-health-scoring.js";
import type { FrameAccessibilitySummary } from "../frame-tree.js";
import type { RouteKeyConfidence } from "../route-key.js";
import type { ReadinessThresholdValues, ScoreModel } from "./thresholds.js";

export type RunType =
  | "initial"
  | "fresh-document"
  | "sibling-record"
  | "new-session"
  | "next-build"
  | "second-locale"
  | "repeat";

/** The independent run types that give D1 evidence. */
export type PersistenceRunType =
  | "fresh-document"
  | "sibling-record"
  | "new-session"
  | "next-build";

export type ReplayVerdict =
  | "DIRECT_STABLE"
  | "RECOVERED_STABLE"
  | "POSITIONAL_STABLE"
  | "AMBIGUOUS"
  | "WRONG_TARGET"
  | "NOT_RESOLVED"
  | "HOST_NOT_RESOLVED"
  | "ABSENT";

export type ElementImportance = "control" | "chrome" | "repeated";
export type DeploymentMode = "extension" | "injected";
export type ConfigId = "baseline" | "configured";
export type PartialKind = "^=" | "$=" | "*=";

/** The optimized selector's shape (`AptySelectorFacts` plus the playback outcome), enough to read q from the 4.4 table. */
export interface SelectorShape {
  levels: number;
  /** Attribute and class conditions on the element's own level. */
  leafConditions: number;
  /** Leaf conditions on an identity attribute: a test attribute, `id`, `name`, `aria-label` or a configured priority attribute. */
  identityAttributeCount: number;
  /** Every level is anchored on an attribute (two-level selectors). */
  allLevelsAttributeAnchored: boolean;
  /** The partial operator on an identity attribute, when the selector uses one. */
  partial: PartialKind | null;
  hasHas: boolean;
  hasNth: boolean;
  tagOnly: boolean;
  /** Two or more rendered matches. */
  ambiguous: boolean;
  resolved: boolean;
  inaccessible: boolean;
}

export interface PrecomputedAnchorQuality {
  q: number;
}

export interface ReachFacts {
  frameCrossOrigin: boolean;
  /** The frame's origin is listed as having Apty's script (injected mode). */
  frameHasAptyScript: boolean;
  shadow: "none" | "open" | "closed";
  canvasDrawn: boolean;
  /** Inside an `inert` or `aria-hidden` subtree yet still clickable. */
  inertClickable: boolean;
}

export interface ReplayPair {
  runType: RunType;
  verdict: ReplayVerdict;
}

export interface ScoredElement {
  key: string;
  stateKey: string;
  frameKey: string;
  importance: ElementImportance;
  /** 0-based ordinal within a repeated group; ignored for other importances. */
  groupOrdinal: number;
  selector: SelectorShape | PrecomputedAnchorQuality;
  reach: ReachFacts;
  visible: boolean;
  hitTest: { points: number; reached: number } | null;
  /** Decided in the frame with `isQualityAccessibleName`, so no raw text leaves it. */
  qualityName: boolean;
  hasVerifiedStableTestAttr: boolean;
  verifiedStableIdOrName: boolean;
  /** The selection's anchors depend on `aria-label`, `title`, `placeholder`, `alt`, `value` or text. */
  anchorsTextDerived: boolean;
  /** `play(sel_C(e, capture), r)` for each later run `r` of the element's state. */
  replays: ReplayPair[];
}

export interface StateInput {
  stateKey: string;
  urlTemplate: string;
  routeConfidence: RouteKeyConfidence;
  /** Two observed screens share this state's RouteKey. */
  mergedWithAnother: boolean;
  /** Navigation commit → DOM stable, one sample per run. */
  readyMsSamples: number[];
  /** Continuously mutating elements that cannot be put in Ignore DOM events. */
  busyNonIgnorableCount: number;
  runTypes: RunType[];
}

export interface ClosedShadowHostFact {
  stateKey: string;
  frameKey: string;
  /** Targets known to sit behind the closed root, which the collector cannot enumerate. */
  targets: number;
}

export interface ApplicationFrameFact {
  stateKey: string;
  frameKey: string;
  crossOrigin: boolean;
  hasAptyScript: boolean;
}

export interface CspFact {
  status: "allows" | "blocks" | "unverified";
  source?: "network" | "meta";
}

export interface CanvasFact {
  stateKey: string;
  frameKey: string;
  /** Share (0–1) of the application frame's viewport the canvas covers. */
  viewportShare: number;
  pointerListeners: boolean;
  domControlsOver: boolean;
}

/** Facts about the application that do not depend on the configuration. Every field has a default. */
export interface ReadinessAppFacts {
  /** Default `extension`. */
  deploymentMode?: DeploymentMode;
  /** SE tick; a `second-locale` run on any state also makes the application multi-locale. */
  multiLocale?: boolean;
  frames?: FrameAccessibilitySummary;
  closedShadowHosts?: ClosedShadowHostFact[];
  applicationFrames?: ApplicationFrameFact[];
  /** Default `unverified`. */
  csp?: CspFact;
  canvases?: CanvasFact[];
  /** Share (0–1) of the SE coverage checklist answered; null when not asked. */
  coverageChecklistAnswered?: number | null;
  /** The run stopped early (budget, cancel or page limit). */
  partial?: boolean;
  budgetPartialFrames?: number;
  nonStandardViewport?: boolean;
  /** Existing frame, virtualization, route and per-page caps, carried through. */
  confidenceCaps?: ConfidenceCap[];
}

export interface ConfigScoreInput {
  configId: ConfigId;
  elements: ScoredElement[];
  states: StateInput[];
  app?: ReadinessAppFacts;
  thresholds?: ReadinessThresholdValues;
}

export interface MetricResult {
  /** 0–100, `100 × numerator / denominator`; null when not measured. */
  value: number | null;
  numerator: number;
  denominator: number;
  exclusions: Record<string, number>;
  notMeasured?: string;
  /** Sub-measures (0–1), null when not measured. */
  components?: Record<string, number | null>;
}

export interface PersistenceResult extends MetricResult {
  measuredPairs: number;
  wrongTargetPairs: number;
  wrongTargetStates: string[];
}

export interface ReadinessDimensions {
  D1: PersistenceResult;
  D2: MetricResult;
  D3: MetricResult;
  D4: MetricResult;
  D5: MetricResult;
  D6: MetricResult;
}

export type ReadinessGateId = "G1" | "G2" | "G3" | "G4" | "G5";

export interface ReadinessGateEvidence {
  count: number;
  total?: number;
  share?: number;
  source?: "network" | "meta";
}

export interface ReadinessGateResult {
  id: ReadinessGateId;
  triggered: boolean;
  status: "triggered" | "clear" | "unverified";
  evidence: ReadinessGateEvidence;
  affectedStates: string[];
}

export interface ReadinessConfidence {
  level: DomHealthConfidence;
  uncapped: DomHealthConfidence;
  /** HIGH criteria that were not met. */
  unmet: string[];
  caps: ConfidenceCap[];
}

export interface EffortStateEntry {
  stateKey: string;
  residualElements: string[];
  gated: boolean;
}

export interface EffortEstimate {
  hours: number;
  residualElements: number;
  gatedStates: number;
  minutesPerElement: number;
  minutesPerGate: number;
  perState: EffortStateEntry[];
}

export type ReadinessGrade =
  | "Excellent"
  | "Good"
  | "Fair"
  | "Needs attention"
  | "High risk"
  | "Blocked"
  | "Not assessed";

export interface RunTypesMeasuredRow {
  stateKey: string;
  measured: Record<RunType, boolean>;
}

export interface ReadinessScoreResult {
  scoreModel: ScoreModel;
  configId: ConfigId;
  score: number | null;
  grade: ReadinessGrade;
  quickScan: boolean;
  evidenceState: EvidenceState;
  analysedElements: number;
  chromeDuplicatesRemoved: number;
  dimensions: ReadinessDimensions;
  gates: ReadinessGateResult[];
  confidence: ReadinessConfidence;
  effort: EffortEstimate;
  runTypesMeasured: RunTypesMeasuredRow[];
}

export interface BaselineConfiguredResult {
  scoreModel: ScoreModel;
  score: number | null;
  grade: ReadinessGrade;
  baseline: ReadinessScoreResult;
  configured?: ReadinessScoreResult;
  uplift: number | null;
}
