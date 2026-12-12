import { describe, expect, it } from "vitest";
import { element, reach, state } from "./__tests__/fixtures";
import {
  assertComparable,
  computeBaselineConfigured,
  computeReadinessScore,
  gradeForReadinessScore,
  scoreUplift,
  weightedReadinessScore,
} from "./score";
import { resolveReadinessThresholds } from "./thresholds";
import type {
  ConfigScoreInput,
  MetricResult,
  ReadinessDimensions,
  ScoredElement,
} from "./types";

const strong = element({ key: "strong" });
const weak = element({
  key: "weak",
  selector: { q: 0.45 },
  reach: reach({ inertClickable: true }),
  hitTest: { points: 9, reached: 0 },
  qualityName: false,
  hasVerifiedStableTestAttr: false,
  replays: [{ runType: "fresh-document", verdict: "AMBIGUOUS" }],
});

function input(
  elements: ScoredElement[],
  overrides: Partial<ConfigScoreInput> = {},
): ConfigScoreInput {
  return {
    configId: "baseline",
    elements,
    states: [state({ readyMsSamples: [3000] })],
    ...overrides,
  };
}

describe("computeReadinessScore", () => {
  it("combines the six dimensions as Σ weight × D / 100, rounded", () => {
    const result = computeReadinessScore(input([strong, weak]));
    const values = Object.fromEntries(
      Object.entries(result.dimensions).map(([k, d]) => [k, d.value]),
    );
    // D1 (1 + 0.25)/2; D2 (1 + 0.45)/2; D3 1/2; D4 one state;
    // D5 0.6·0.5 + 0.25·τ(3000) + 0.15·1; D6 0.4·0.5 + 0.4·0.5 + 0.2
    expect(values).toEqual({
      D1: expect.closeTo(62.5, 10),
      D2: expect.closeTo(72.5, 10),
      D3: 50,
      D4: 100,
      D5: expect.closeTo(57.5, 10),
      D6: expect.closeTo(60, 10),
    });
    // (30·62.5 + 25·72.5 + 15·50 + 10·100 + 10·57.5 + 10·60) / 100 = 66.125
    expect(result).toMatchObject({
      scoreModel: "dr1",
      score: 66,
      grade: "Needs attention",
      quickScan: false,
      evidenceState: "HEALTHY_EVIDENCE",
      analysedElements: 2,
      confidence: { level: "LOW" },
      effort: { residualElements: 1, gatedStates: 0, hours: 0.2 },
    });
    expect(result.gates.every((g) => !g.triggered)).toBe(true);
  });

  it("is a Quick scan with no score or grade when D1 has no fresh-document run, even with a gate triggered", () => {
    const sibling = element({
      reach: reach({ shadow: "closed" }),
      replays: [{ runType: "sibling-record", verdict: "DIRECT_STABLE" }],
    });
    const result = computeReadinessScore(
      input([sibling], {
        states: [state({ runTypes: ["initial", "sibling-record"] })],
      }),
    );
    expect(result).toMatchObject({
      score: null,
      grade: "Not assessed",
      quickScan: true,
      evidenceState: "PARTIAL_EVIDENCE",
    });
    expect(result.dimensions.D1.notMeasured).toBe("no fresh-document run");
    expect(result.dimensions.D2.value).toBe(100);
    expect(result.gates.find((g) => g.id === "G1")?.triggered).toBe(true);
  });

  it("grades Blocked when a gate triggers, keeping the number", () => {
    const result = computeReadinessScore(
      input([strong, weak], {
        app: { csp: { status: "blocks", source: "meta" } },
      }),
    );
    expect(result.score).toBe(66);
    expect(result.grade).toBe("Blocked");
    expect(result.effort.gatedStates).toBe(1);
  });

  it("gives no score without analysed elements", () => {
    const result = computeReadinessScore(input([]));
    expect(result).toMatchObject({
      score: null,
      grade: "Not assessed",
      evidenceState: "NO_EVIDENCE",
    });
  });

  it("counts chrome once across states and reports the state × run-type matrix", () => {
    const nav = (stateKey: string) =>
      element({ key: "nav", stateKey, importance: "chrome" });
    const result = computeReadinessScore(
      input([nav("s1"), nav("s2"), strong], {
        states: [
          state({ stateKey: "s1" }),
          state({
            stateKey: "s2",
            runTypes: ["initial", "fresh-document", "next-build"],
          }),
        ],
      }),
    );
    expect(result.analysedElements).toBe(2);
    expect(result.chromeDuplicatesRemoved).toBe(1);
    expect(result.runTypesMeasured[1]).toEqual({
      stateKey: "s2",
      measured: {
        initial: true,
        "fresh-document": true,
        "sibling-record": false,
        "new-session": false,
        "next-build": true,
        "second-locale": false,
        repeat: false,
      },
    });
  });

  it("applies resolved threshold overrides", () => {
    const { values } = resolveReadinessThresholds({ gradeNeedsAttention: 67 });
    const result = computeReadinessScore(
      input([strong, weak], { thresholds: values }),
    );
    expect(result.grade).toBe("High risk");
  });
});

describe("grade bands", () => {
  it.each([
    [100, "Excellent"],
    [90, "Excellent"],
    [89, "Good"],
    [80, "Good"],
    [79, "Fair"],
    [70, "Fair"],
    [69, "Needs attention"],
    [50, "Needs attention"],
    [49, "High risk"],
    [0, "High risk"],
  ] as const)("%i → %s", (score, grade) => {
    expect(gradeForReadinessScore(score)).toBe(grade);
  });

  const dimensionsAt = (value: number | null): ReadinessDimensions => {
    const metric: MetricResult = {
      value,
      numerator: 0,
      denominator: 0,
      exclusions: {},
    };
    return {
      D1: {
        ...metric,
        measuredPairs: 0,
        wrongTargetPairs: 0,
        wrongTargetStates: [],
      },
      D2: metric,
      D3: metric,
      D4: metric,
      D5: metric,
      D6: metric,
    };
  };

  it("rounds 89.5 up to an Excellent 90 despite float noise, and 89.49 down to 89", () => {
    expect(weightedReadinessScore(dimensionsAt(89.5))).toBe(90);
    expect(gradeForReadinessScore(90)).toBe("Excellent");
    expect(weightedReadinessScore(dimensionsAt(89.49))).toBe(89);
  });

  it("gives no score when any dimension is unmeasured", () => {
    const dims = dimensionsAt(80);
    expect(
      weightedReadinessScore({ ...dims, D4: { ...dims.D4, value: null } }),
    ).toBeNull();
  });
});

describe("computeBaselineConfigured", () => {
  const configuredElements = [strong, { ...strong, key: "weak" }];

  it("headlines Configured and reports the uplift over Baseline", () => {
    const result = computeBaselineConfigured(
      input([strong, weak]),
      input(configuredElements, { configId: "configured" }),
    );
    expect(result.baseline.score).toBe(66);
    expect(result.configured?.score).toBe(99);
    expect(result).toMatchObject({
      scoreModel: "dr1",
      score: 99,
      grade: "Excellent",
      uplift: 33,
    });
  });

  it("headlines Baseline with no uplift when no proposal was verified", () => {
    const result = computeBaselineConfigured(input([strong, weak]));
    expect(result.score).toBe(66);
    expect(result.uplift).toBeNull();
    expect("configured" in result).toBe(false);
  });

  it("has no uplift when either side is a Quick scan", () => {
    const quick = element({ replays: [] });
    const result = computeBaselineConfigured(
      input([strong]),
      input([quick], { configId: "configured" }),
    );
    expect(result.grade).toBe("Not assessed");
    expect(result.uplift).toBeNull();
  });
});

describe("score models", () => {
  it("refuses to compare results from different models, a missing model being legacy", () => {
    expect(() =>
      assertComparable({ scoreModel: "dr1" }, { scoreModel: "dr1" }),
    ).not.toThrow();
    expect(() => assertComparable({}, { scoreModel: "legacy" })).not.toThrow();
    expect(() => assertComparable({ scoreModel: "dr1" }, {})).toThrow(
      "dr1 vs legacy",
    );
    expect(() =>
      assertComparable({ scoreModel: "legacy-b10" }, { scoreModel: "dr1" }),
    ).toThrow("legacy-b10 vs dr1");
  });

  it("reports an uplift only between two scores of the same model", () => {
    expect(
      scoreUplift(
        { scoreModel: "dr1", score: 58 },
        { scoreModel: "dr1", score: 84 },
      ),
    ).toBe(26);
    expect(
      scoreUplift({ score: 58 }, { scoreModel: "dr1", score: 84 }),
    ).toBeNull();
    expect(
      scoreUplift(
        { scoreModel: "legacy-b10", score: 58 },
        { scoreModel: "dr1", score: 84 },
      ),
    ).toBeNull();
    expect(
      scoreUplift(
        { scoreModel: "dr1", score: null },
        { scoreModel: "dr1", score: 84 },
      ),
    ).toBeNull();
  });
});
