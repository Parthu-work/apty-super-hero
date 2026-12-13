/**
 * Input and output shapes of the DOM Config engine. The profile shapes
 * themselves (`DomProfile`, `DomProfileV2`) live in `@apty/dom-snapshot`,
 * next to the collector that writes them.
 */

export type {
  BehaviorProbe,
  DomProfile,
  DomProfileFrame,
  DomProfileNode,
  DomProfileV2,
  ZIndexSource,
} from "@apty/dom-snapshot";

import type { DomConfigSchema, DomProfileV2 } from "@apty/dom-snapshot";
import type { RunType } from "../dom-evidence/run-types.js";
import type { AptyDomConfig } from "./apty-export.js";
import type { ElementEvidenceRun } from "./classify.js";
import type { CaptureMinimisation } from "./value-lens.js";

export type RunLabel = "initial" | "after-reload" | "repeat";

export interface RunMeta {
  label: RunLabel;
  /** The run type it earned (`classifyRun`, an import's own type); absent: read from `label`. */
  runType?: RunType;
  /** Only ever copied from the input; the engine reads no clock. */
  capturedAt?: string;
  urlShape?: string;
  aptyPresent: boolean;
  extensionNoisePresent: boolean;
  stateFingerprint?: string;
  partial?: boolean;
  stateMismatch?: boolean;
}

export interface ProfileRun {
  meta: RunMeta;
  profile: DomProfileV2;
  /** Its values were minimised for keeping (D-DR8); `sortKey` is the raw run's, so runs keep their order. */
  minimised?: { sortKey: string };
}

export interface PageCapture {
  pageId: string;
  label: string;
  runs: ProfileRun[];
  /** How the page was captured; the engine does not read it. */
  origin?: "crawl" | "manual" | "import";
  /** For a page added by hand: the tab's URL when its first run was captured, only when it holds no withheld value (`keepableUrl`); the verify sweep loads it fresh. */
  freshUrl?: string;
  /** For a page added by hand: the clicks the SE made from a start screen to reach it (`RecordedPath`). */
  recordedPath?: RecordedPath;
}

/** One click the SE made while recording, and the state fingerprint once the DOM settled after it. */
export interface RecordedPathStep {
  frameKey: string;
  /** Structural path (`buildComposedDomPath`): no page text. */
  domPath: string;
  /** `computeTargetId` with the path's salt. */
  targetId: string;
  action: "click" | "dblclick";
  /** Empty when the SE clicked again before this click's screen settled (unconfirmed). */
  fingerprint: string;
  /** The control looked destructive or submit-like when recorded: the path is never replayed. */
  unsafe?: true;
}

/**
 * How the SE reached a page added by hand: a start screen, loaded fresh,
 * then their clicks. No typed value and no label is ever kept; typing
 * only marks the path (`typed`), which is then not replayed. On the
 * device, `startUrl` keeps only the start's origin and path, or null.
 */
export interface RecordedPath {
  startUrl: string | null;
  startFingerprint: string;
  salt: string;
  steps: RecordedPathStep[];
  typed: boolean;
}

export interface ApplicationCapture {
  applicationName: string;
  pages: PageCapture[];
  /** Set once the capture was minimised for keeping (D-DR8). */
  minimised?: CaptureMinimisation;
}

/**
 * The two modes of a condition in Apty's DOM Settings editor: "Attribute
 * Name" tests the attribute's name (stored as key `selection`);
 * "Attribute Value" tests the value of the attribute named in `attribute`
 * (stored as that key).
 */
export type RuleCategory = "Attribute Name" | "Attribute Value";

/** The editor's operator labels; `aptyOperator` gives the stored names. */
export type RuleOperator =
  | "Equals"
  | "Not equals"
  | "Contains"
  | "Does not contain"
  | "In"
  | "Not in"
  | "Regex";

export interface RuleCondition {
  category: RuleCategory;
  /** The attribute whose value an "Attribute Value" condition tests. */
  attribute?: string;
  operator: RuleOperator;
  /** As typed in the editor; for In and Not in, the items joined by ", ". */
  value: string;
  /** In and Not in: the list Apty stores. */
  items?: string[];
}

export type RuleTarget = "id" | "class" | "attribute-name" | "attribute-value";

export type RuleEvidence =
  | "observed_change"
  | "pattern"
  | "record_specific"
  | "noise"
  | "heuristic"
  | "pii";

export type RuleConfidence =
  | "set-diff"
  | "element-diff"
  | "shape"
  | "convention";

export type RuleGroup = "main" | "review" | "record-specific";

export interface Rule {
  id: string;
  target: RuleTarget;
  /** Combined with ANY: Apty ORs the conditions of its ignore list. */
  conditions: RuleCondition[];
  evidence: RuleEvidence;
  confidence: RuleConfidence;
  reason: string;
  pages: string[];
  coveredValueCount: number;
  exampleValues: string[];
  group: RuleGroup;
  /**
   * A class condition: Apty tests the element's whole class value and,
   * on a hit, uses none of its classes. These are the class tokens seen
   * stable on some page that sit on the same elements and would go too.
   */
  collateralClassTokens?: number;
  /** Set by the verify sweep (DOM Config v2); absent when it did not run. */
  verification?: RuleVerificationSummary;
}

export type RuleVerificationStatus =
  | "accepted"
  | "review"
  | "rejected"
  | "not-verified";

export type RuleVerificationReason =
  | "no-effect"
  | "harm-only"
  | "harm-outweighs-rescue"
  | "budget"
  | "combined-harm"
  | "no-fresh-state"
  | "states-not-verified";

/** Design 5.3: elements the rule rescued and harmed, over the states it changed a selection in. */
export interface RuleVerificationSummary {
  status: RuleVerificationStatus;
  rescued: number;
  harmed: number;
  reason?: RuleVerificationReason;
  states: string[];
}

export type VerifiedStateStatus =
  | "verified"
  | "repeat"
  | "unreachable"
  | "skipped"
  | "failed";

/**
 * Why a state gave no verdicts: a visit that kept its document (a repeat:
 * `no-baseline`, `same-document`, `navigation-type`), a stop, a top frame
 * that did not answer, or a state that could not be loaded fresh again:
 * no URL and no click path (`no-path`), a page added by hand that no
 * fresh load reproduces (`needs-se-steps`), a click path that could not
 * be replayed (`click-path-failed`), an arrival the state's
 * fingerprint did not confirm (`state-not-confirmed`), or a recorded path
 * that is not replayed: it needed typing (`path-needs-typing`), it
 * clicked a destructive-looking control (`path-unsafe-step`), or its
 * start URL was not kept (`path-start-unknown`).
 */
export type VerifiedStateReason =
  | "no-baseline"
  | "same-document"
  | "navigation-type"
  | "stopped"
  | "capture-unanswered"
  | "replay-unanswered"
  | "no-path"
  | "needs-se-steps"
  | "click-path-failed"
  | "state-not-confirmed"
  | "path-needs-typing"
  | "path-unsafe-step"
  | "path-start-unknown";

export interface ReportVerification {
  status: "complete" | "partial" | "skipped";
  accepted: number;
  review: number;
  rejected: number;
  notVerified: number;
  states: Array<{
    stateKey: string;
    status: VerifiedStateStatus;
    reason?: VerifiedStateReason;
    /** What the frame said when a click of the path was refused, for the JSON report. */
    detail?: string;
    configsChecked: number;
    elements: number;
    partial: boolean;
  }>;
  combinedPasses: number;
}

/** One Partial Selector condition: Apty keeps capture group 1 of `pattern` from the attribute's value. */
export interface PartialSelectorRule {
  id: string;
  attribute: string;
  pattern: string;
  /** Where the kept part sits in the value, which decides `^=`, `$=` or `*=`. */
  keeps: "start" | "end" | "middle";
  reason: string;
  pages: string[];
  coveredValueCount: number;
  /** Distinct parts kept: one per element it tells apart. */
  elementCount: number;
  exampleValues: string[];
  exampleParts: string[];
  /** Values seen unchanged that the pattern also fits. */
  stableMatches: number;
  /** Set by the verify sweep (DOM Config v2); absent when it did not run. */
  verification?: RuleVerificationSummary;
}

export interface RejectedRule {
  rule: Rule;
  reason: string;
  stableMatches: number;
}

export interface ManualReviewItem {
  target: RuleTarget;
  name: string;
  reason: string;
  valueCount: number;
  pages: string[];
}

export type DefaultIgnoreRule =
  | "attribute-name"
  | "id-for-digits"
  | "class-tether";

/** Something Apty already ignores with no configuration: reported, never emitted as a rule. */
export interface CoveredByDefaultsItem {
  target: RuleTarget;
  name: string;
  /** The values in a generalized form, when that form is safe to show. */
  generalized: string | null;
  defaultRule: DefaultIgnoreRule;
  valueCount: number;
  pages: string[];
  exampleValues: string[];
}

export type SettingBasis = "measured" | "derived" | "default";

export interface Setting<T> {
  value: T;
  basis: SettingBasis;
  reason: string;
}

export interface AttributePriorityEntry {
  name: string;
  reason: string;
  /** Distinct stable values / occurrences; null for positions fixed by kind. */
  uniqueness: number | null;
  stablePages: number;
  /** Not proposed from the capture: kept from the chosen application type's preset. */
  fromPreset?: boolean;
}

export interface PriorityDiffEntry {
  name: string;
  proposedPosition: number | null;
  defaultPosition: number | null;
}

export interface AttributePriority extends Setting<string> {
  entries: AttributePriorityEntry[];
  /** The library's order when neither the application nor its type sets one. */
  defaultPriority: string[];
  /** Apty's application-type presets, for comparison. */
  typePresets: Array<{ code: string; type: string; priority: string[] }>;
  diff: PriorityDiffEntry[];
}

/** One Ignore DOM events condition and the source it was derived from. */
export interface DomEventRule {
  id: string;
  condition: RuleCondition;
  tag: string;
  /** The highest rate seen, in observer callbacks per second. */
  callbacksPerSecond: number;
  reason: string;
  pages: string[];
}

/** A continuously changing element that is listed, never proposed. */
export interface NotProposedSource {
  tag: string;
  reason: string;
  pages: string[];
}

export interface IgnoreDomEventsSetting extends Setting<RuleCondition[]> {
  rules: DomEventRule[];
  notProposed: NotProposedSource[];
}

export interface ZIndexSourceSummary {
  value: number;
  tag: string | null;
  id: string | null;
  class: string | null;
  pages: string[];
}

export interface ExcludedZIndex {
  value: number;
  source: string;
  pages: string[];
}

export interface MaxZIndexSetting extends Setting<number> {
  appMax: number | null;
  /** Null when the highest value's element is unknown (a schema 1 profile records only the number). */
  appMaxSource: ZIndexSourceSummary | null;
  excluded: ExcludedZIndex[];
}

export interface ContainerScoreThreshold {
  referenceConfigValue: number;
  reconstructedModelValue: number;
  basis: "default";
  reason: string;
}

export interface IframeEntry {
  pages: string[];
  src: string;
  crossOrigin: boolean | null;
  kind: "application" | "extension" | "overlay";
  analyzed: boolean;
  reason: string;
  needsHandling: boolean;
}

export type CoverageKey =
  | "entry-forms"
  | "detail-pages"
  | "list-grid-pages"
  | "modals-dialogs"
  | "popups"
  | "dropdown-panels"
  | "tooltips"
  | "side-panels"
  | "print-report-views"
  | "embedded-documents"
  | "click-only-states";

export type CoverageStatus =
  | "captured"
  | "not-applicable"
  | "planned"
  | "not-captured";

export interface CoverageItem {
  key: CoverageKey;
  status: CoverageStatus;
  /** Captured pages whose markup suggests this kind of state. */
  candidates: string[];
}

export interface CoverageReport {
  items: CoverageItem[];
  notCaptured: CoverageKey[];
}

export type WarningCode =
  | "weak-selectors"
  | "pii-values"
  | "names-not-detected"
  | "incomplete-capture"
  | "state-mismatch"
  | "single-run-pages"
  | "no-test-attributes"
  | "rejected-rules"
  | "apty-inconsistent"
  | "truncated"
  | "unconfirmed-noise"
  | "covered-by-defaults"
  | "closed-shadow-roots"
  | "legacy-closed-shadow-roots"
  | "large-dom"
  | "rule-cap";

export interface ReportWarning {
  code: WarningCode;
  severity: "info" | "warn";
  message: string;
  pages: string[];
  count: number;
}

export interface WeakSelector {
  /** `.RptTable` or `[name="delete"]`; `[value withheld]` stands in for a value that is not safe to show. */
  selector: string;
  maxPerPage: number;
  pages: string[];
}

export type PageStatus = "stable" | "changing" | "unreliable" | "single-run";

export interface RunSummary {
  label: RunLabel;
  capturedAt: string | null;
  urlShape: string | null;
  aptyPresent: boolean;
  extensionNoisePresent: boolean;
  partial: boolean;
  stateMismatch: boolean;
  elementCount: number;
}

export interface ValueDiffEntry {
  name: string;
  change: "added" | "removed" | "count";
  /** PII-shaped values read `[PII value hidden]`. */
  value: string;
  fromCount: number;
  toCount: number;
}

export interface TagDiffEntry {
  tag: string;
  fromCount: number;
  toCount: number;
}

export interface RunPairDiff {
  from: number;
  to: number;
  values: ValueDiffEntry[];
  tags: TagDiffEntry[];
  noiseValues: ValueDiffEntry[];
  noiseTags: TagDiffEntry[];
  truncated: boolean;
}

export interface PageSummary {
  pageId: string;
  label: string;
  status: PageStatus;
  runs: RunSummary[];
  diffs: RunPairDiff[];
  maxZIndex: number | null;
  shadowHosts: string[];
  iframeCount: number;
}

export interface UnreadyPage {
  pageId: string;
  label: string;
  reason: "single-run" | "unreliable";
}

export interface NoiseEntry {
  matcher: string;
  owner: string;
  source: "apty" | "extension" | "overlay";
  count: number;
  pages: string[];
}

export interface UnconfirmedNoiseEntry {
  marker: string;
  count: number;
  pages: string[];
}

export interface TruncationEntry {
  pageId: string;
  run: number;
  kind:
    | "distinct-values"
    | "value-length"
    | "stored-chars"
    | "collector"
    | "runs"
    | "pages";
  name: string | null;
  dropped: number;
}

export interface NotMeasuredEntry {
  item: string;
  text: string;
}

export interface Assumption {
  code: string;
  text: string;
}

export interface PiiCounts {
  email: number;
  phone: number;
  digits: number;
}

export interface DomConfigReport {
  applicationName: string;
  toolVersion: string;
  ruleListVersion: string;
  captureDates: string[];
  pages: PageSummary[];
  rules: Rule[];
  partialSelectors: PartialSelectorRule[];
  rejectedRules: RejectedRule[];
  manualReview: ManualReviewItem[];
  coveredByDefaults: CoveredByDefaultsItem[];
  attributePriority: AttributePriority;
  shadowDom: Setting<boolean>;
  debounce: Setting<number>;
  ignoreEvents: IgnoreDomEventsSetting;
  maxZIndex: MaxZIndexSetting;
  containerScoreThreshold: ContainerScoreThreshold;
  clickAdvance: Setting<null>;
  iframes: IframeEntry[];
  coverage: CoverageReport;
  weakSelectors: WeakSelector[];
  warnings: ReportWarning[];
  unreadyPages: UnreadyPage[];
  notMeasured: NotMeasuredEntry[];
  noise: NoiseEntry[];
  unconfirmedNoise: UnconfirmedNoiseEntry[];
  truncations: TruncationEntry[];
  piiCounts: PiiCounts;
  assumptions: Assumption[];
  openQuestions: string[];
  /** DOM Config v2: the verify sweep's account; absent when it did not run. */
  verification?: ReportVerification;
  /** DOM Config v2: what 5.x will run, the Baseline merged with the exported overrides. */
  effectiveConfig?: EffectiveConfig;
}

export type BaselineSource = "defaults" | "preset" | "tenant" | "preset+tenant";

/** Something the proposal holds that 5.x cannot express, left out of the export. */
export interface InexpressibleItem {
  setting: "ignoreElementSelectionConditions" | "ignoreDomChangeConditions";
  condition: RuleCondition;
  reason: string;
}

export interface EffectiveConfig {
  baseline: BaselineSource;
  overrides: AptyDomConfig;
  /** `maxZIndex` is left out: 5.x stores it but nothing reads it (D-DR6). */
  effective: Omit<DomConfigSchema, "maxZIndex">;
  /** The overrides' partial rows replace a partial function the Baseline already had. */
  replacesBaselinePartial: boolean;
  inexpressible: InexpressibleItem[];
}

export interface DomConfigReportOptions {
  /** Settings → Troubleshooting entries (`id:prefix`, `class:prefix`, `tag:name`). */
  ignoredRoots?: readonly string[];
  /** The application type code in Apty (`WORKDAY`), when known: its preset's priority items are kept in the export. */
  applicationType?: string;
  /** The SE says the application is used in several languages. */
  multiLocale?: boolean;
  /** The SE says the client deploys often (design, section 5.1, row 6). */
  deploysOften?: boolean;
  /** Element records per page and run, for element-observed change (correlation keys). */
  elementEvidence?: Record<string, readonly ElementEvidenceRun[]>;
  coverage?: Partial<
    Record<CoverageKey, Exclude<CoverageStatus, "not-captured">>
  >;
}
