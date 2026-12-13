/**
 * Which configs the verify sweep tests in each state (DOM Readiness
 * design, section 5.3): the Baseline B, B+k for each candidate k, and the
 * combined B+K*, each the F3 merge of B with the candidates' overrides.
 */
import {
  type DomConfigSchema,
  domConfigSchema,
  mergeDomConfig,
  type PartialSelectorCondition,
} from "@apty/dom-snapshot";
import { toRuleNode } from "../dom-config/apty-export.js";
import type { PartialSelectorRule, Rule } from "../dom-config/types.js";
import { isIndependentRun } from "../dom-evidence/run-types.js";
import { DEFAULT_VERIFY_LIMITS } from "./limits.js";
import type {
  CandidateRule,
  PlannedConfig,
  StatePlan,
  VerificationPlan,
  VerifyStateInput,
} from "./types.js";

export const BASELINE_CONFIG_ID = "B";
export const COMBINED_CONFIG_ID = "B+K*";

/** 5.x's server builds the partial function from the rows on save; only its presence matters to the merge and the compiler. */
export const PARTIAL_ROWS_FUNCTION =
  "/* compiled from partialSelectorsConditions */";

export function candidateConfigId(ruleId: string): string {
  return `B+${ruleId}`;
}

function isPartialSelectorRule(
  rule: CandidateRule,
): rule is PartialSelectorRule {
  return !("conditions" in rule);
}

function partialRows(
  rules: readonly PartialSelectorRule[],
): PartialSelectorCondition[] {
  return rules.map((rule, i) => ({
    type: i === 0 ? "IF" : "OR_IF",
    category: "ATTRIBUTE",
    key: rule.attribute,
    relation: "pattern",
    value: [rule.pattern],
  }));
}

/** The overrides a set of candidates adds: their ignore conditions ORed, their partial rows in order. */
export function candidateOverrides(
  rules: readonly CandidateRule[],
): DomConfigSchema {
  const partials = rules.filter(isPartialSelectorRule);
  const ignores = rules.filter(
    (rule): rule is Rule => !isPartialSelectorRule(rule),
  );
  return domConfigSchema({
    ignoreElementSelectionConditions: toRuleNode(
      ignores.flatMap((rule) => rule.conditions),
    ),
    ...(partials.length
      ? {
          partialSelectorsFunction: PARTIAL_ROWS_FUNCTION,
          partialSelectorsConditions: partialRows(partials),
        }
      : {}),
  });
}

function planned(
  id: string,
  role: PlannedConfig["role"],
  baseline: DomConfigSchema,
  rules: readonly CandidateRule[],
): PlannedConfig {
  const overrides = candidateOverrides(rules);
  return {
    id,
    role,
    ruleIds: rules.map((rule) => rule.id),
    overrides,
    schema:
      role === "baseline" ? baseline : mergeDomConfig(baseline, overrides),
  };
}

/** B+K* for the given accepted rules, for the combined pass. */
export function combinedConfig(
  baseline: DomConfigSchema,
  rules: readonly CandidateRule[],
): PlannedConfig {
  return planned(COMBINED_CONFIG_ID, "combined", baseline, rules);
}

/**
 * Per state with at least two independent runs: B, then B+k for the
 * candidates in input order while the budget lasts (B and B+K* take two
 * slots), then B+K* over the candidates tested. Candidates past the
 * budget are not verified in that state.
 */
export function planVerification(
  candidates: readonly CandidateRule[],
  baseline: DomConfigSchema,
  states: readonly VerifyStateInput[],
  limits: { maxConfigsPerState?: number } = {},
): VerificationPlan {
  const maxConfigs =
    limits.maxConfigsPerState ?? DEFAULT_VERIFY_LIMITS.maxConfigsPerState;
  const candidateSlots = Math.max(0, maxConfigs - 2);
  const tested = candidates.slice(0, candidateSlots);
  const overflow = candidates.slice(candidateSlots).map((rule) => rule.id);

  const eligible = states.filter(
    (state) => state.runTypes.filter(isIndependentRun).length >= 2,
  );
  const plans: StatePlan[] = eligible.map((state) => ({
    stateKey: state.stateKey,
    configs: [
      planned(BASELINE_CONFIG_ID, "baseline", baseline, []),
      ...tested.map((rule) =>
        planned(candidateConfigId(rule.id), "candidate", baseline, [rule]),
      ),
      ...(tested.length ? [combinedConfig(baseline, tested)] : []),
    ],
    notVerified: overflow,
    partial: overflow.length > 0,
  }));

  const notVerified =
    plans.length === 0 ? candidates.map((rule) => rule.id) : overflow;
  return {
    states: plans,
    skippedStates: states
      .filter((state) => !eligible.includes(state))
      .map((state) => ({
        stateKey: state.stateKey,
        reason: "fewer-than-two-independent-runs" as const,
      })),
    notVerified,
    partial: notVerified.length > 0,
  };
}
