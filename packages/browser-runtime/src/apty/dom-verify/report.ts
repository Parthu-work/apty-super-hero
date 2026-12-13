/**
 * The verify sweep's outcome on the DOM Config report: each rule and
 * Partial Selector row gets its verification, and the report the sweep's
 * per-state account.
 */
import type {
  DomConfigReport,
  ReportVerification,
  RuleVerificationSummary,
} from "../dom-config/types.js";
import type { SweepResult } from "./sweep.js";
import type { CandidateRule, RuleVerification } from "./types.js";

/** Every rule of the report, then its Partial Selector rows, in report order: the order the budget admits them. */
export function verificationCandidates(
  report: DomConfigReport,
): CandidateRule[] {
  return [...report.rules, ...report.partialSelectors];
}

function summary(rule: RuleVerification): RuleVerificationSummary {
  return {
    status: rule.status,
    rescued: rule.rescued,
    harmed: rule.harmed,
    states: rule.states,
    ...(rule.reason ? { reason: rule.reason } : {}),
  };
}

const NOT_VERIFIED: RuleVerificationSummary = {
  status: "not-verified",
  rescued: 0,
  harmed: 0,
  states: [],
};

export function withVerification(
  report: DomConfigReport,
  result: SweepResult,
): DomConfigReport {
  const byId = new Map(
    result.selection.rules.map((rule) => [rule.ruleId, summary(rule)]),
  );
  const verificationOf = (id: string) => byId.get(id) ?? NOT_VERIFIED;
  const rules = report.rules.map((rule) => ({
    ...rule,
    verification: verificationOf(rule.id),
  }));
  const partialSelectors = report.partialSelectors.map((row) => ({
    ...row,
    verification: verificationOf(row.id),
  }));
  const all = [...rules, ...partialSelectors].map((r) => r.verification);
  const count = (status: RuleVerificationSummary["status"]) =>
    all.filter((v) => v.status === status).length;
  const verification: ReportVerification = {
    status: result.partial ? "partial" : "complete",
    accepted: count("accepted"),
    review: count("review"),
    rejected: count("rejected"),
    notVerified: count("not-verified"),
    states: result.states.map((state) => ({
      stateKey: state.stateKey,
      status: state.status,
      ...(state.reason ? { reason: state.reason } : {}),
      ...(state.detail ? { detail: state.detail } : {}),
      configsChecked: state.configsChecked,
      elements: state.elements,
      partial: state.partial,
    })),
    combinedPasses: result.selection.combined.passes.length,
  };
  return { ...report, rules, partialSelectors, verification };
}

/** D-DR5: the SE skipped verification; every rule stays not verified. */
export function withVerificationSkipped(
  report: DomConfigReport,
): DomConfigReport {
  return {
    ...report,
    rules: report.rules.map((rule) => ({
      ...rule,
      verification: NOT_VERIFIED,
    })),
    partialSelectors: report.partialSelectors.map((row) => ({
      ...row,
      verification: NOT_VERIFIED,
    })),
    verification: {
      status: "skipped",
      accepted: 0,
      review: 0,
      rejected: 0,
      notVerified: report.rules.length + report.partialSelectors.length,
      states: [],
      combinedPasses: 0,
    },
  };
}
