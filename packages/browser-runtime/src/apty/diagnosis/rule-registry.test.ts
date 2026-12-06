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

describe("every rule a check names has a generic label (owner C9-1)", () => {
  it("covers each rule ID in the checks' source and in RuleId", async () => {
    const { readdirSync, readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const { fileURLToPath } = await import("node:url");
    const { RULE_LABELS } = await import("@apty/agent-core");
    const root = fileURLToPath(new URL("../..", import.meta.url));
    const sources = (readdirSync(root, { recursive: true }) as string[])
      .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))
      .map((f) => readFileSync(join(root, f), "utf8"));
    const named = new Set<string>();
    for (const text of sources) {
      for (const m of text.matchAll(
        /ruleId: "([A-Z0-9/-]+)"|"([A-Z0-9]{2,5}(?:-[A-Z0-9/]+){1,3})" as RuleId/g,
      )) {
        named.add(m[1] ?? m[2] ?? "");
      }
    }
    const types = readFileSync(join(root, "apty/diagnosis/types.ts"), "utf8");
    const union = types.match(/export type RuleId =([^;]+);/)?.[1] ?? "";
    for (const m of union.matchAll(/"([^"]+)"/g)) named.add(m[1] ?? "");
    expect(named.size).toBeGreaterThan(100);
    expect([...named].filter((ruleId) => !RULE_LABELS[ruleId])).toEqual([]);
  });
});
