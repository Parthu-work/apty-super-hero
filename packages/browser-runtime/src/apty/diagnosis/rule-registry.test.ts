import { describe, expect, it } from "vitest";
import { withRuleRegistry } from "./rule-registry.js";
import type { DiagnosisResult } from "./types.js";

const cause = (ruleId: string) => ({
  ruleId,
  params: {},
  summary: ruleId,
  fix: "f",
  evidence: [],
  cardPageId: "1",
});
const result = (ruleIds: string[]): DiagnosisResult => ({
  packId: "element-not-found",
  cardPageId: "1",
  verifiedOn: "x",
  subject: { kind: "workflow", matched: [] },
  gates: [],
  verdict: {
    status: "cause_found",
    headline: "h",
    causes: ruleIds.map(cause),
  },
  confidence: "likely",
  files: [],
  notChecked: [],
});

describe("withRuleRegistry (WP13)", () => {
  const registry = { candidates: ["SEL-07"] };

  it("takes a demoted rule out of the issues, leaving the active ones", () => {
    const out = withRuleRegistry(result(["SEL-07", "ST5-01"]), registry);
    expect(out.verdict.status).toBe("cause_found");
    expect(out.verdict.causes.map((c) => c.ruleId)).toEqual(["ST5-01"]);
  });

  it("makes the verdict possible causes when every cause is demoted", () => {
    const out = withRuleRegistry(result(["SEL-07"]), registry);
    expect(out.verdict).toMatchObject({
      status: "candidates",
      causes: [{ ruleId: "SEL-07" }],
    });
  });

  it("leaves a result with no demoted rule, or no issue, as it is", () => {
    const plain = result(["ST5-01"]);
    expect(withRuleRegistry(plain, registry)).toBe(plain);
    expect(withRuleRegistry(result(["SEL-07"]))).toEqual(result(["SEL-07"]));
  });
});
