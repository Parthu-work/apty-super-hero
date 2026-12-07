import { describe, expect, it } from "vitest";
import { demotedRules, RULE_REGISTRY, ruleStatus } from "./registry.js";

describe("rule registry (WP13)", () => {
  it("keeps every rule active unless the owner's registry demotes it", () => {
    expect(RULE_REGISTRY.candidates).toEqual([]);
    expect(ruleStatus("SEL-07")).toBe("active");
    expect(ruleStatus("SEL-07", { candidates: ["SEL-07"] })).toBe("candidate");
  });

  it("demotes at 20 marks or more with a precision below 99%, never on fewer marks", () => {
    const row = (ruleId: string, marks: number, correct: number) => ({
      ruleId,
      marks,
      correct,
      precision: correct / marks,
    });
    expect(
      demotedRules([
        row("W5-01", 20, 19),
        row("W5-02", 19, 0),
        row("W5-03", 100, 99),
        row("A-1", 200, 197),
      ]),
    ).toEqual(["A-1", "W5-01"]);
  });
});
