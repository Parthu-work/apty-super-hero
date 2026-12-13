/**
 * Rule selection from verify-sweep verdict tables (DOM Readiness design,
 * section 5.3, steps 2–4). Pure: the tables come from the sweep, the
 * combined evaluation from the caller.
 */
import { anchorQuality, verdictCredit } from "../dom-readiness/metrics.js";
import type { ReplayVerdict } from "../dom-readiness/types.js";
import { DEFAULT_VERIFY_LIMITS, type VerifyLimits } from "./limits.js";
import type {
  CombinedOutcomeRow,
  CombinedPass,
  ConfigOutcome,
  ElementVerdictRow,
  RuleSelection,
  RuleTest,
  RuleVerification,
} from "./types.js";

export interface SelectRulesInput {
  baselineId: string;
  rows: readonly ElementVerdictRow[];
  tests: readonly RuleTest[];
  /** Rules the budget left untested. */
  notVerified?: readonly string[];
  /** The replays under B+K* for the given rule ids; without it the accepted set is not checked together. */
  evaluateCombined?: (
    ruleIds: readonly string[],
  ) => readonly CombinedOutcomeRow[];
  limits?: Partial<
    Pick<VerifyLimits, "reviewRescueRatio" | "maxCombinedPasses">
  >;
}

interface Change {
  rises: boolean;
  falls: boolean;
}

function minCredit(outcome: ConfigOutcome): number | null {
  let min: number | null = null;
  for (const verdict of outcome.verdicts) {
    if (verdict === "ABSENT") continue;
    const credit = verdictCredit(verdict);
    min = min === null ? credit : Math.min(min, credit);
  }
  return min;
}

const MISSES: ReadonlySet<ReplayVerdict> = new Set([
  "WRONG_TARGET",
  "NOT_RESOLVED",
  "HOST_NOT_RESOLVED",
]);

function misses(outcome: ConfigOutcome): boolean {
  return outcome.verdicts.some((verdict) => MISSES.has(verdict));
}

/**
 * Whether the D1 credit (weakest pair) or q rises, falls, or both, from
 * `base` to `other`. q is compared only when both selections find the
 * element (D-DR12): a per-load id that misses on the next load has no
 * anchor quality to lose to the positional selector that rescues it.
 */
export function outcomeChange(
  base: ConfigOutcome,
  other: ConfigOutcome,
): Change {
  const baseCredit = minCredit(base);
  const otherCredit = minCredit(other);
  const creditMeasured = baseCredit !== null && otherCredit !== null;
  const qComparable = !misses(base) && !misses(other);
  const baseQ = anchorQuality(base.selector);
  const otherQ = anchorQuality(other.selector);
  return {
    rises:
      (creditMeasured && otherCredit > baseCredit) ||
      (qComparable && otherQ > baseQ),
    falls:
      (creditMeasured && otherCredit < baseCredit) ||
      (qComparable && otherQ < baseQ),
  };
}

function rowKey(row: {
  stateKey: string;
  key: string;
  ordinal?: number;
}): string {
  return JSON.stringify([row.stateKey, row.key, row.ordinal ?? 0]);
}

function compareCodeUnits(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function measureRule(
  rows: readonly ElementVerdictRow[],
  baselineId: string,
  configId: string,
): Pick<RuleVerification, "rescued" | "harmed" | "states"> {
  let rescued = 0;
  let harmed = 0;
  const states = new Set<string>();
  for (const row of rows) {
    const base = row.byConfig[baselineId];
    const other = row.byConfig[configId];
    if (!base || !other) continue;
    states.add(row.stateKey);
    const change = outcomeChange(base, other);
    if (change.rises) rescued++;
    if (change.falls) harmed++;
  }
  return { rescued, harmed, states: [...states].sort(compareCodeUnits) };
}

function classify(
  ruleId: string,
  measured: Pick<RuleVerification, "rescued" | "harmed" | "states">,
  reviewRatio: number,
): RuleVerification {
  const { rescued, harmed } = measured;
  const base = { ruleId, ...measured };
  if (rescued > 0 && harmed === 0) return { ...base, status: "accepted" };
  if (harmed > 0 && rescued >= reviewRatio * harmed) {
    return { ...base, status: "review" };
  }
  return {
    ...base,
    status: "rejected",
    reason:
      rescued === 0 && harmed === 0
        ? "no-effect"
        : rescued === 0
          ? "harm-only"
          : "harm-outweighs-rescue",
  };
}

function combinedHarm(
  rows: readonly ElementVerdictRow[],
  baselineId: string,
  combined: readonly CombinedOutcomeRow[],
): number {
  const baseByRow = new Map(
    rows.flatMap((row) => {
      const base = row.byConfig[baselineId];
      return base ? [[rowKey(row), base] as const] : [];
    }),
  );
  let harmed = 0;
  for (const row of combined) {
    const base = baseByRow.get(rowKey(row));
    if (base && outcomeChange(base, row.outcome).falls) harmed++;
  }
  return harmed;
}

/** The accepted rule with the smallest net benefit (rescued − harmed); ties go to the first id in code-unit order. */
function weakestRule(rules: readonly RuleVerification[]): RuleVerification {
  return [...rules].sort(
    (a, b) =>
      a.rescued - a.harmed - (b.rescued - b.harmed) ||
      compareCodeUnits(a.ruleId, b.ruleId),
  )[0]!;
}

/**
 * Accept (rescued > 0, harmed = 0), review (harmed > 0, rescued ≥ 3 ×
 * harmed) or reject each tested rule; untested ones are not verified.
 * Then the accepted set is evaluated together: while it harms an
 * element, the weakest accepted rule goes back to review, for at most
 * two passes.
 */
export function selectRules(input: SelectRulesInput): RuleSelection {
  const reviewRatio =
    input.limits?.reviewRescueRatio ?? DEFAULT_VERIFY_LIMITS.reviewRescueRatio;
  const maxPasses =
    input.limits?.maxCombinedPasses ?? DEFAULT_VERIFY_LIMITS.maxCombinedPasses;
  const notVerified = new Set(input.notVerified ?? []);

  const rules = new Map<string, RuleVerification>();
  for (const { ruleId, configId } of input.tests) {
    if (notVerified.has(ruleId)) continue;
    rules.set(
      ruleId,
      classify(
        ruleId,
        measureRule(input.rows, input.baselineId, configId),
        reviewRatio,
      ),
    );
  }
  for (const ruleId of notVerified) {
    rules.set(ruleId, {
      ruleId,
      status: "not-verified",
      rescued: 0,
      harmed: 0,
      states: [],
      reason: "budget",
    });
  }

  const passes: CombinedPass[] = [];
  let accepted = [...rules.values()].filter(
    (rule) => rule.status === "accepted",
  );
  if (input.evaluateCombined) {
    while (accepted.length > 0 && passes.length < maxPasses) {
      const ruleIds = accepted
        .map((rule) => rule.ruleId)
        .sort(compareCodeUnits);
      const harmed = combinedHarm(
        input.rows,
        input.baselineId,
        input.evaluateCombined(ruleIds),
      );
      if (harmed === 0) {
        passes.push({ ruleIds, harmed });
        break;
      }
      const dropped = weakestRule(accepted);
      passes.push({ ruleIds, harmed, dropped: dropped.ruleId });
      rules.set(dropped.ruleId, {
        ...dropped,
        status: "review",
        reason: "combined-harm",
      });
      accepted = accepted.filter((rule) => rule !== dropped);
    }
  }

  const last = passes[passes.length - 1];
  return {
    rules: [...rules.values()].sort((a, b) =>
      compareCodeUnits(a.ruleId, b.ruleId),
    ),
    accepted: accepted.map((rule) => rule.ruleId).sort(compareCodeUnits),
    combined: {
      passes,
      settled: last ? last.harmed === 0 : null,
    },
    partial: notVerified.size > 0,
  };
}
