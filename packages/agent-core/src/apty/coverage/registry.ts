/**
 * SE flow WP13: each rule's status, `active` or `candidate`. A candidate
 * rule's finding is a possible cause to check, never an issue. Rules leave
 * `active` only through `tooling/scripts/rule-registry.mjs`, which the owner
 * runs on the pilot's exported precision CSV: a rule with at least 20 marks
 * and a precision below 99% is demoted.
 */
import { DEMOTED_RULE_IDS } from "./registry-data.js";

export type RuleStatus = "active" | "candidate";

export interface RuleRegistry {
  /** Rule IDs demoted to candidate; every other rule is active. */
  candidates: readonly string[];
}

export const RULE_REGISTRY: RuleRegistry = { candidates: DEMOTED_RULE_IDS };

export const DEMOTION = { minMarks: 20, minPrecision: 0.99 } as const;

export function ruleStatus(
  ruleId: string,
  registry: RuleRegistry = RULE_REGISTRY,
): RuleStatus {
  return registry.candidates.includes(ruleId) ? "candidate" : "active";
}

/** One rule's marks from the SEs: how many, and how many said it was right. */
export interface RulePrecision {
  ruleId: string;
  marks: number;
  correct: number;
  /** `correct / marks`; null with no marks. */
  precision: number | null;
}

/** The rules the demotion test puts at candidate, sorted. */
export function demotedRules(rows: readonly RulePrecision[]): string[] {
  return rows
    .filter(
      (row) =>
        row.marks >= DEMOTION.minMarks &&
        row.correct / row.marks < DEMOTION.minPrecision,
    )
    .map((row) => row.ruleId)
    .sort();
}
