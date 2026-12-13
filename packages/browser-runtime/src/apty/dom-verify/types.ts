import type { DomConfigSchema } from "@apty/dom-snapshot";
import type { PartialSelectorRule, Rule } from "../dom-config/types.js";
import type { RunType } from "../dom-evidence/run-types.js";
import type {
  PrecomputedAnchorQuality,
  ReplayVerdict,
  SelectorShape,
} from "../dom-readiness/types.js";

/** An ignore rule, or a Partial Selector row verified like one (design, section 5.4). */
export type CandidateRule = Rule | PartialSelectorRule;

export interface VerifyStateInput {
  stateKey: string;
  runTypes: RunType[];
}

export type PlannedConfigRole = "baseline" | "candidate" | "combined";

export interface PlannedConfig {
  id: string;
  role: PlannedConfigRole;
  ruleIds: string[];
  /** What the candidates add to the Baseline (empty for the Baseline itself): the input to `ruleCanAffect`. */
  overrides: DomConfigSchema;
  /** `mergeDomConfig(baseline, overrides)`: what 5.x would run. */
  schema: DomConfigSchema;
}

export interface StatePlan {
  stateKey: string;
  configs: PlannedConfig[];
  /** Candidates past the config budget in this state. */
  notVerified: string[];
  partial: boolean;
}

export interface SkippedState {
  stateKey: string;
  reason: "fewer-than-two-independent-runs";
}

export interface VerificationPlan {
  states: StatePlan[];
  skippedStates: SkippedState[];
  /** Candidates tested in no state. */
  notVerified: string[];
  partial: boolean;
}

/** One element's replays under one config. */
export interface ConfigOutcome {
  /** One verdict per later independent run; ABSENT pairs are ignored. */
  verdicts: ReplayVerdict[];
  selector: SelectorShape | PrecomputedAnchorQuality;
}

export interface ElementVerdictRow {
  stateKey: string;
  key: string;
  ordinal?: number;
  /** A config the element is absent from selects as the Baseline does. */
  byConfig: Record<string, ConfigOutcome>;
}

export interface CombinedOutcomeRow {
  stateKey: string;
  key: string;
  ordinal?: number;
  outcome: ConfigOutcome;
}

export interface RuleTest {
  ruleId: string;
  configId: string;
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
  | "combined-harm";

export interface RuleVerification {
  ruleId: string;
  status: RuleVerificationStatus;
  rescued: number;
  harmed: number;
  /** States where the rule changed at least one element's selection. */
  states: string[];
  reason?: RuleVerificationReason;
}

export interface CombinedPass {
  ruleIds: string[];
  harmed: number;
  /** The accepted rule removed after this pass. */
  dropped?: string;
}

export interface CombinedResult {
  passes: CombinedPass[];
  /** The last evaluated set did no harm; null when nothing was evaluated. */
  settled: boolean | null;
}

export interface RuleSelection {
  rules: RuleVerification[];
  /** K*: the accepted rules after the combined pass, in code-unit order. */
  accepted: string[];
  combined: CombinedResult;
  partial: boolean;
}
