/**
 * SE flow WP13: a check's verdict with the rule registry applied. A cause
 * whose rule is a `candidate` is never an issue: with other causes left it
 * moves to the case's possible causes (aggregate demotes it there too);
 * with none left the verdict is "candidates".
 */
import { RULE_REGISTRY, type RuleRegistry, ruleStatus } from "@apty/agent-core";
import type { DiagnosisResult } from "./types.js";

export function withRuleRegistry(
  result: DiagnosisResult,
  registry: RuleRegistry = RULE_REGISTRY,
): DiagnosisResult {
  if (result.verdict.status !== "cause_found") return result;
  const active = result.verdict.causes.filter(
    (cause) => ruleStatus(cause.ruleId, registry) === "active",
  );
  if (active.length === result.verdict.causes.length) return result;
  return {
    ...result,
    verdict:
      active.length > 0
        ? { ...result.verdict, causes: active }
        : { ...result.verdict, status: "candidates" },
  };
}
