/**
 * The DOM Config half of a DOM Readiness pilot record (K4, D-DR11): which
 * rules the verify sweep accepted and the SE exported, and what "Check for
 * drift" found after the next release. `tooling/scripts/
 * dom-readiness-pilot-record.mjs` merges it with the validation bundle.
 *
 * Numbers, rule ids and hashes only. State keys are URL shapes or names
 * the SE typed, so only their hashes leave; the same hash in both halves
 * is what ties a drift break to the rules verified in its state. Drift
 * selectors are already minimised by `driftBaseline`; any that is not
 * identifier-shaped is dropped rather than trusted.
 */
import { fnv1a } from "@apty/dom-snapshot";
import { type ExportChoices, isExportedV2 } from "../dom-config/apty-export.js";
import type {
  DomConfigReport,
  RuleVerificationSummary,
} from "../dom-config/types.js";
import type { DriftResult } from "./drift.js";
import { isCheckableSelector } from "./keepable.js";
import { isReachReason } from "./sweep.js";

export const PILOT_EVIDENCE_SCHEMA = "apty-dom-readiness-pilot-evidence/1";

const DRIFT_REASONS = new Set(["url", "selectors", "frame-not-found"]);

interface PilotRuleEvidence {
  id: string;
  kind: "rule" | "partial-selector";
  status: RuleVerificationSummary["status"];
  /** In DOM Config v2's export with the SE's ticks at download time. */
  exported: boolean;
  rescued: number;
  harmed: number;
  /** Hashes of the states where the rule changed a selection. */
  states: string[];
}

interface PilotDomConfigEvidence {
  verification: {
    status: "complete" | "partial";
    accepted: number;
    review: number;
    rejected: number;
    notVerified: number;
    combinedPasses: number;
  };
  rules: PilotRuleEvidence[];
}

interface PilotDriftEvidence {
  breaking: number;
  states: Array<{
    stateKey: string;
    status: DriftResult["states"][number]["status"];
    reason: string | null;
    checked: number;
    absent: number;
    notCheckable: number;
    breaking: Array<{
      tag: string;
      role: string;
      selector: string | null;
      verdict: string;
    }>;
  }>;
}

export interface PilotEvidence {
  schema: typeof PILOT_EVIDENCE_SCHEMA;
  generatedAt: string;
  domConfig: PilotDomConfigEvidence | null;
  drift: PilotDriftEvidence | null;
}

function pilotStateHash(stateKey: string): string {
  return fnv1a(stateKey);
}

function domConfigEvidence(
  report: DomConfigReport,
  choices: ExportChoices,
): PilotDomConfigEvidence | null {
  const verification = report.verification;
  if (!verification || verification.status === "skipped") return null;
  const rule =
    (kind: PilotRuleEvidence["kind"]) =>
    (item: {
      id: string;
      verification?: RuleVerificationSummary;
    }): PilotRuleEvidence[] =>
      item.verification
        ? [
            {
              id: item.id,
              kind,
              status: item.verification.status,
              exported: isExportedV2(item, choices),
              rescued: item.verification.rescued,
              harmed: item.verification.harmed,
              states: item.verification.states.map(pilotStateHash),
            },
          ]
        : [];
  return {
    verification: {
      status: verification.status,
      accepted: verification.accepted,
      review: verification.review,
      rejected: verification.rejected,
      notVerified: verification.notVerified,
      combinedPasses: verification.combinedPasses,
    },
    rules: [
      ...report.rules.flatMap(rule("rule")),
      ...report.partialSelectors.flatMap(rule("partial-selector")),
    ],
  };
}

function driftEvidence(drift: DriftResult): PilotDriftEvidence {
  return {
    breaking: drift.breaking,
    states: drift.states.map((state) => ({
      stateKey: pilotStateHash(state.stateKey),
      status: state.status,
      reason: state.reason
        ? DRIFT_REASONS.has(state.reason) || isReachReason(state.reason)
          ? state.reason
          : "error"
        : null,
      checked: state.checked,
      absent: state.absent,
      notCheckable: state.notCheckable,
      breaking: state.breaking.map((b) => ({
        tag: b.tag,
        role: b.role,
        selector: isCheckableSelector(b.selector) ? b.selector : null,
        verdict: b.verdict,
      })),
    })),
  };
}

export function pilotEvidence(input: {
  report: DomConfigReport | null;
  choices: ExportChoices;
  drift: DriftResult | null;
  generatedAt?: Date;
}): PilotEvidence {
  return {
    schema: PILOT_EVIDENCE_SCHEMA,
    generatedAt: (input.generatedAt ?? new Date()).toISOString(),
    domConfig: input.report
      ? domConfigEvidence(input.report, input.choices)
      : null,
    drift: input.drift ? driftEvidence(input.drift) : null,
  };
}
