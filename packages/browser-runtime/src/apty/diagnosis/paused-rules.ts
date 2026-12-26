/**
 * The kill switch on a check pack's result: a rule the organization policy
 * pauses keeps its row, as "?" with what to collect, and loses its cause.
 */
import {
  collectFor,
  disabledRules,
  type OrgPolicyState,
  pausedReason,
} from "@apty/agent-core";
import { loadOrgPolicy } from "../../runtime/org-policy.js";
import type { DiagnosisResult, GateResult, Verdict } from "./types.js";

const pausedGate = (gate: GateResult): GateResult => ({
  ...gate,
  status: "unknown",
  reason: "rulePaused",
  params: { collect: collectFor(gate.ruleId) },
  detail: pausedReason(gate.ruleId),
  evidence: [],
});

/** `result` without the paused rules' answers. @internal exported for tests */
export function withPausedRules(
  result: DiagnosisResult,
  state: OrgPolicyState,
): DiagnosisResult {
  const disabled = disabledRules(state);
  const causes = result.verdict.causes.filter((c) => !disabled.has(c.ruleId));
  const dropped = result.verdict.causes.filter((c) => disabled.has(c.ruleId));
  const [firstDropped] = dropped;
  if (!firstDropped && !result.gates.some((g) => disabled.has(g.ruleId))) {
    return result;
  }
  const [first] = causes;
  const verdict: Verdict = !firstDropped
    ? result.verdict
    : first
      ? { ...result.verdict, headline: first.summary, causes }
      : {
          status: "no_cause_in_data",
          headline: pausedReason(firstDropped.ruleId),
          causes: [],
          nextCheck: "sendSupport",
        };
  return {
    ...result,
    verdict,
    ...(firstDropped && !first ? { confidence: "unknown" as const } : {}),
    gates: result.gates.map((g) =>
      disabled.has(g.ruleId) ? pausedGate(g) : g,
    ),
  };
}

/** `check`'s result with the policy as read now. */
export async function withPolicyPauses(
  check: Promise<DiagnosisResult> | DiagnosisResult,
): Promise<DiagnosisResult> {
  const [result, state] = await Promise.all([check, loadOrgPolicy()]);
  return withPausedRules(result, state);
}
