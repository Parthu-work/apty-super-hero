import { domConfigSchema, mergeDomConfig } from "@apty/dom-snapshot";
import { describe, expect, it } from "vitest";
import type { PartialSelectorRule, Rule } from "../dom-config/types";
import {
  BASELINE_CONFIG_ID,
  COMBINED_CONFIG_ID,
  candidateOverrides,
  combinedConfig,
  PARTIAL_ROWS_FUNCTION,
  planVerification,
} from "./plan";

function rule(id: string, pattern = `^${id}-\\d+$`): Rule {
  return {
    id,
    target: "id",
    conditions: [
      {
        category: "Attribute Value",
        attribute: "id",
        operator: "Regex",
        value: pattern,
      },
    ],
    evidence: "observed_change",
    confidence: "element-diff",
    reason: "",
    pages: [],
    coveredValueCount: 1,
    exampleValues: [],
    group: "main",
  };
}

const PARTIAL: PartialSelectorRule = {
  id: "p1",
  attribute: "data-row",
  pattern: "^(row)-\\d+$",
  keeps: "start",
  reason: "",
  pages: [],
  coveredValueCount: 1,
  elementCount: 1,
  exampleValues: [],
  exampleParts: [],
  stableMatches: 0,
};

const PRESET = domConfigSchema({
  attributePriority: ["aria-label", "title", "href", "id"],
  ignoreElementSelectionConditions: {
    type: "condition",
    operator: "regex",
    left: { kind: "var", source: "attribute", key: "id" },
    right: { kind: "literal", value: "^ember" },
  },
});

const TWO_RUNS = {
  stateKey: "s1",
  runTypes: ["initial", "fresh-document", "fresh-document"],
} as const;

describe("candidateOverrides", () => {
  it("writes ignore conditions as the export does and partial rows behind a function marker", () => {
    const overrides = candidateOverrides([rule("a"), PARTIAL, rule("b")]);

    expect(overrides.ignoreElementSelectionConditions).toMatchObject({
      type: "group",
      operator: "OR",
      children: [
        { left: { key: "id" }, right: { value: "^a-\\d+$" } },
        { left: { key: "id" }, right: { value: "^b-\\d+$" } },
      ],
    });
    expect(overrides.partialSelectorsFunction).toBe(PARTIAL_ROWS_FUNCTION);
    expect(overrides.partialSelectorsConditions).toEqual([
      {
        type: "IF",
        category: "ATTRIBUTE",
        key: "data-row",
        relation: "pattern",
        value: ["^(row)-\\d+$"],
      },
    ]);
  });

  it("adds nothing for no candidates", () => {
    expect(candidateOverrides([])).toEqual(domConfigSchema());
  });
});

describe("planVerification", () => {
  it("plans B, B+k per candidate and B+K* through the F3 merge in each eligible state", () => {
    const plan = planVerification([rule("a"), rule("b")], PRESET, [TWO_RUNS]);
    const configs = plan.states[0]!.configs;

    expect(configs.map((c) => [c.id, c.role, c.ruleIds])).toEqual([
      [BASELINE_CONFIG_ID, "baseline", []],
      ["B+a", "candidate", ["a"]],
      ["B+b", "candidate", ["b"]],
      [COMBINED_CONFIG_ID, "combined", ["a", "b"]],
    ]);
    expect(configs[0]!.schema).toBe(PRESET);
    expect(configs[1]!.schema).toEqual(
      mergeDomConfig(PRESET, candidateOverrides([rule("a")])),
    );
    expect(configs[1]!.schema.ignoreElementSelectionConditions).toMatchObject({
      operator: "OR",
      children: [
        { right: { value: "^ember" } },
        { right: { value: "^a-\\d+$" } },
      ],
    });
    expect(plan.partial).toBe(false);
  });

  it("skips states without two independent runs", () => {
    const plan = planVerification([rule("a")], PRESET, [
      TWO_RUNS,
      { stateKey: "s2", runTypes: ["initial", "fresh-document", "repeat"] },
    ]);

    expect(plan.states.map((s) => s.stateKey)).toEqual(["s1"]);
    expect(plan.skippedStates).toEqual([
      { stateKey: "s2", reason: "fewer-than-two-independent-runs" },
    ]);
  });

  it("marks candidates past the 64-config budget not verified and the plan partial", () => {
    const candidates = Array.from({ length: 63 }, (_, i) =>
      rule(`r${String(i).padStart(2, "0")}`),
    );
    const plan = planVerification(candidates, PRESET, [TWO_RUNS]);
    const state = plan.states[0]!;

    expect(state.configs).toHaveLength(64);
    expect(state.notVerified).toEqual(["r62"]);
    expect(state.partial).toBe(true);
    expect(plan.notVerified).toEqual(["r62"]);
    expect(plan.partial).toBe(true);
  });

  it("leaves every candidate not verified when no state is eligible", () => {
    const plan = planVerification([rule("a")], PRESET, [
      { stateKey: "s1", runTypes: ["initial"] },
    ]);

    expect(plan.states).toEqual([]);
    expect(plan.notVerified).toEqual(["a"]);
  });

  it("rebuilds B+K* for an accepted subset", () => {
    expect(
      combinedConfig(PRESET, [PARTIAL]).schema.partialSelectorsConditions,
    ).toHaveLength(1);
  });
});
