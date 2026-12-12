import { describe, expect, it } from "vitest";
import { element, reach, shape, state } from "./__tests__/fixtures";
import {
  analysedElements,
  anchorQuality,
  importanceWeight,
  isMultiLocale,
  isQualityAccessibleName,
  measureAnchorQuality,
  measureInteraction,
  measurePersistence,
  measureReachability,
  measureScreenIdentifiability,
  measureSemantics,
  percentile,
  readinessTimeScore,
} from "./metrics";

describe("analysedElements", () => {
  it("counts a chrome element once per application, keeping its first occurrence, but never merges controls", () => {
    const { elements, chromeDuplicatesRemoved } = analysedElements([
      element({ key: "nav", stateKey: "s1", importance: "chrome" }),
      element({ key: "nav", stateKey: "s2", importance: "chrome" }),
      element({ key: "nav", stateKey: "s3", importance: "chrome" }),
      element({ key: "save", stateKey: "s1" }),
      element({ key: "save", stateKey: "s2" }),
    ]);
    expect(chromeDuplicatesRemoved).toBe(2);
    expect(elements.map((e) => `${e.key}@${e.stateKey}`)).toEqual([
      "nav@s1",
      "save@s1",
      "save@s2",
    ]);
  });
});

describe("importanceWeight", () => {
  it("weights control 1, chrome 0.5, and repeated 1 for the first three members then 0.25", () => {
    expect(importanceWeight({ importance: "control", groupOrdinal: 7 })).toBe(
      1,
    );
    expect(importanceWeight({ importance: "chrome", groupOrdinal: 0 })).toBe(
      0.5,
    );
    const repeated = [0, 1, 2, 3, 4].map((groupOrdinal) =>
      importanceWeight({ importance: "repeated", groupOrdinal }),
    );
    expect(repeated).toEqual([1, 1, 1, 0.25, 0.25]);
  });
});

describe("measurePersistence (D1, 4.3)", () => {
  it("weights credits by importance per run type and combines the types by α", () => {
    const d1 = measurePersistence([
      element({
        key: "a",
        stateKey: "s1",
        replays: [
          { runType: "fresh-document", verdict: "DIRECT_STABLE" },
          { runType: "sibling-record", verdict: "RECOVERED_STABLE" },
        ],
      }),
      element({
        key: "b",
        stateKey: "s1",
        importance: "chrome",
        replays: [
          { runType: "fresh-document", verdict: "POSITIONAL_STABLE" },
          { runType: "sibling-record", verdict: "ABSENT" },
        ],
      }),
      element({
        key: "c",
        stateKey: "s2",
        importance: "repeated",
        groupOrdinal: 3,
        replays: [
          { runType: "fresh-document", verdict: "WRONG_TARGET" },
          { runType: "repeat", verdict: "DIRECT_STABLE" },
          { runType: "initial", verdict: "DIRECT_STABLE" },
        ],
      }),
    ]);
    // P_fresh = (1·1 + 0.5·0.5 + 0.25·0) / 1.75 = 5/7; P_sibling = 0.8 / 1
    // D1 = (0.35·5/7 + 0.25·0.8) / (0.35 + 0.25) = 0.45 / 0.6
    expect(d1.components?.["fresh-document"]).toBeCloseTo(5 / 7, 10);
    expect(d1.components?.["sibling-record"]).toBeCloseTo(0.8, 10);
    expect(d1.components?.["new-session"]).toBeNull();
    expect(d1.numerator).toBeCloseTo(0.45, 10);
    expect(d1.denominator).toBeCloseTo(0.6, 10);
    expect(d1.value).toBeCloseTo(75, 10);
    expect(d1.exclusions).toEqual({
      absent: 1,
      repeat: 1,
      notPersistenceRun: 1,
    });
    expect(d1.measuredPairs).toBe(4);
    expect(d1.wrongTargetPairs).toBe(1);
    expect(d1.wrongTargetStates).toEqual(["s2"]);
  });

  it("excludes ABSENT pairs instead of scoring them as broken", () => {
    const withAbsent = measurePersistence([
      element({ key: "a" }),
      element({
        key: "b",
        replays: [{ runType: "fresh-document", verdict: "ABSENT" }],
      }),
    ]);
    expect(withAbsent.value).toBe(100);
    expect(withAbsent.denominator).toBeCloseTo(0.35, 10);
    expect(withAbsent.exclusions.absent).toBe(1);
  });

  it("uses all four α when every independent run type is measured", () => {
    const verdicts = {
      "fresh-document": "DIRECT_STABLE",
      "sibling-record": "NOT_RESOLVED",
      "new-session": "DIRECT_STABLE",
      "next-build": "HOST_NOT_RESOLVED",
    } as const;
    const d1 = measurePersistence([
      element({
        replays: Object.entries(verdicts).map(([runType, verdict]) => ({
          runType: runType as keyof typeof verdicts,
          verdict,
        })),
      }),
    ]);
    // (0.35·1 + 0.25·0 + 0.25·1 + 0.15·0) / 1.0
    expect(d1.value).toBeCloseTo(60, 10);
  });

  it("is NOT_MEASURED without a fresh-document pair, even when other run types were measured", () => {
    const siblingOnly = measurePersistence([
      element({
        replays: [{ runType: "sibling-record", verdict: "DIRECT_STABLE" }],
      }),
    ]);
    expect(siblingOnly.value).toBeNull();
    expect(siblingOnly.notMeasured).toBe("no fresh-document run");
    expect(siblingOnly.components?.["sibling-record"]).toBe(1);

    const freshAllAbsent = measurePersistence([
      element({
        replays: [
          { runType: "fresh-document", verdict: "ABSENT" },
          { runType: "repeat", verdict: "DIRECT_STABLE" },
        ],
      }),
    ]);
    expect(freshAllAbsent.value).toBeNull();
    expect(freshAllAbsent.measuredPairs).toBe(0);
  });
});

describe("anchorQuality (D2 q table, 4.4)", () => {
  it.each([
    ["one level, one identity attribute, exact", shape(), 1],
    [
      "one level, two conditions, exact",
      shape({ leafConditions: 2, identityAttributeCount: 1 }),
      0.85,
    ],
    [
      "one level, one non-identity condition (read as the 0.85 row)",
      shape({ identityAttributeCount: 0 }),
      0.85,
    ],
    ["one level, ^= partial", shape({ partial: "^=" }), 0.7],
    ["one level, $= partial", shape({ partial: "$=" }), 0.7],
    ["two levels, both attribute-anchored", shape({ levels: 2 }), 0.6],
    [
      "two levels, not both anchored (read as the 0.35 row)",
      shape({ levels: 2, allLevelsAttributeAnchored: false }),
      0.35,
    ],
    ["a :has() descendant", shape({ hasHas: true }), 0.45],
    ["a *= partial", shape({ partial: "*=" }), 0.45],
    ["three or more levels", shape({ levels: 4 }), 0.35],
    [
      "tag only",
      shape({ tagOnly: true, leafConditions: 0, identityAttributeCount: 0 }),
      0.2,
    ],
    ["nth-child anywhere", shape({ hasNth: true }), 0],
    ["ambiguous", shape({ ambiguous: true }), 0],
    ["not resolved", shape({ resolved: false }), 0],
    ["inaccessible", shape({ inaccessible: true }), 0],
    ["nth beats :has()", shape({ hasNth: true, hasHas: true }), 0],
  ])("%s → %s", (_label, selector, q) => {
    expect(anchorQuality(selector)).toBe(q);
  });

  it("takes a precomputed q, clamped to 0–1", () => {
    expect(anchorQuality({ q: 0.6 })).toBe(0.6);
    expect(anchorQuality({ q: 1.4 })).toBe(1);
    expect(anchorQuality({ q: -1 })).toBe(0);
  });
});

describe("measureAnchorQuality (D2)", () => {
  it("is Σ w·q / Σ w", () => {
    const d2 = measureAnchorQuality([
      element({ selector: { q: 1 } }),
      element({ importance: "chrome", selector: shape({ hasHas: true }) }),
      element({
        importance: "repeated",
        groupOrdinal: 5,
        selector: shape({ hasNth: true }),
      }),
    ]);
    // (1·1 + 0.5·0.45 + 0.25·0) / 1.75 = 1.225 / 1.75
    expect(d2.numerator).toBeCloseTo(1.225, 10);
    expect(d2.denominator).toBeCloseTo(1.75, 10);
    expect(d2.value).toBeCloseTo(70, 10);
  });

  it("is not measured with no analysed elements", () => {
    expect(measureAnchorQuality([]).value).toBeNull();
  });
});

describe("measureReachability (D3, 4.5)", () => {
  const elements = [
    element({ key: "top" }),
    element({ key: "xo", reach: reach({ frameCrossOrigin: true }) }),
    element({
      key: "xo-script",
      reach: reach({ frameCrossOrigin: true, frameHasAptyScript: true }),
    }),
    element({ key: "closed", reach: reach({ shadow: "closed" }) }),
    element({ key: "open", reach: reach({ shadow: "open" }) }),
    element({ key: "canvas", reach: reach({ canvasDrawn: true }) }),
    element({ key: "inert", reach: reach({ inertClickable: true }) }),
    element({ key: "row", importance: "chrome" }),
  ];

  it("reaches cross-origin frames in extension mode", () => {
    const d3 = measureReachability(elements, "extension");
    // top, xo, xo-script, open, row(0.5) of a 7.5 total weight
    expect(d3.numerator).toBeCloseTo(4.5, 10);
    expect(d3.denominator).toBeCloseTo(7.5, 10);
    expect(d3.value).toBeCloseTo(60, 10);
  });

  it("loses cross-origin frames without Apty's script in injected mode", () => {
    const d3 = measureReachability(elements, "injected");
    expect(d3.numerator).toBeCloseTo(3.5, 10);
    expect(d3.value).toBeCloseTo((3.5 / 7.5) * 100, 10);
  });
});

describe("measureScreenIdentifiability (D4, 4.6)", () => {
  it("scores a unique urlTemplate 1, shared URLs by route confidence, and merged states 0", () => {
    const d4 = measureScreenIdentifiability([
      state({ stateKey: "a", urlTemplate: "/a", routeConfidence: "low" }),
      state({ stateKey: "b1", urlTemplate: "/b", routeConfidence: "high" }),
      state({ stateKey: "b2", urlTemplate: "/b", routeConfidence: "medium" }),
      state({ stateKey: "c", urlTemplate: "/c", mergedWithAnother: true }),
      state({ stateKey: "d1", urlTemplate: "/d", routeConfidence: "low" }),
      state({ stateKey: "d2", urlTemplate: "/d", routeConfidence: "low" }),
    ]);
    // (1 + 0.8 + 0.5 + 0 + 0.2 + 0.2) / 6
    expect(d4.numerator).toBeCloseTo(2.7, 10);
    expect(d4.denominator).toBe(6);
    expect(d4.value).toBeCloseTo(45, 10);
  });
});

describe("D5 components (4.7)", () => {
  it("scores τ 1 at ≤ 1000 ms, 0 at ≥ 5000 ms and linearly between", () => {
    expect(readinessTimeScore(500)).toBe(1);
    expect(readinessTimeScore(1000)).toBe(1);
    expect(readinessTimeScore(3000)).toBe(0.5);
    expect(readinessTimeScore(4000)).toBe(0.25);
    expect(readinessTimeScore(5000)).toBe(0);
    expect(readinessTimeScore(9000)).toBe(0);
  });

  it("takes the nearest-rank p90", () => {
    const tenth = Array.from({ length: 10 }, (_, i) => (i + 1) * 100);
    expect(percentile(tenth, 0.9)).toBe(900);
    expect(percentile([3000, 800], 0.9)).toBe(3000);
    expect(percentile([], 0.9)).toBeNull();
  });
});

describe("measureInteraction (D5)", () => {
  const elements = [
    element({ key: "full", hitTest: { points: 9, reached: 9 } }),
    element({ key: "six", hitTest: { points: 9, reached: 6 } }),
    element({ key: "five", hitTest: { points: 9, reached: 5 } }),
    element({ key: "clipped", hitTest: { points: 6, reached: 4 } }),
    element({ key: "hidden", visible: false }),
    element({ key: "untested", hitTest: null }),
  ];
  const states = [
    state({
      stateKey: "s1",
      readyMsSamples: [800, 3000],
      busyNonIgnorableCount: 0,
    }),
    state({ stateKey: "s2", readyMsSamples: [5000], busyNonIgnorableCount: 2 }),
    state({ stateKey: "s3", readyMsSamples: [], busyNonIgnorableCount: 10 }),
  ];

  it("is 0.60·H + 0.25·τ + 0.15·ν with τ and ν averaged per state", () => {
    const d5 = measureInteraction(elements, states);
    // H = 3/4 (6 of 9, and 4 of 6 sampled points, pass)
    // τ = mean(τ(3000) = 0.5, τ(5000) = 0); s3 has no samples
    // ν = mean(1, 1 − 2/5, 1 − min(1, 10/5)) = 1.6 / 3, not 1 − min(1, 12/5) = 0
    expect(d5.components).toEqual({
      hitTest: 0.75,
      readiness: 0.25,
      noise: expect.closeTo(1.6 / 3, 10),
    });
    expect(d5.numerator).toBeCloseTo(0.45 + 0.0625 + 0.08, 10);
    expect(d5.denominator).toBeCloseTo(1, 10);
    expect(d5.value).toBeCloseTo(59.25, 10);
    expect(d5.exclusions).toEqual({
      notVisible: 1,
      noHitTest: 1,
      statesWithoutReadySamples: 1,
    });
  });

  it("drops an unmeasured component's weight rather than scoring it 0", () => {
    const d5 = measureInteraction(
      [element({ hitTest: null })],
      [state({ readyMsSamples: [3000], busyNonIgnorableCount: 0 })],
    );
    expect(d5.components?.hitTest).toBeNull();
    // (0.25·0.5 + 0.15·1) / 0.40
    expect(d5.value).toBeCloseTo(68.75, 10);
  });
});

describe("isQualityAccessibleName (D6 n)", () => {
  it.each([
    [null, false],
    ["", false],
    ["   ", false],
    ["Button", false],
    ["  click   HERE ", false],
    ["icon", false],
    ["123", false],
    ["1,234", false],
    ["Save order", true],
    ["Step 2", true],
  ])("%j → %s", (name, quality) => {
    expect(isQualityAccessibleName(name)).toBe(quality);
  });
});

describe("measureSemantics (D6, 4.8)", () => {
  const elements = [
    element({ qualityName: true, hasVerifiedStableTestAttr: true }),
    element({
      qualityName: true,
      hasVerifiedStableTestAttr: false,
      verifiedStableIdOrName: true,
      anchorsTextDerived: true,
    }),
    element({ qualityName: false, hasVerifiedStableTestAttr: false }),
    element({
      qualityName: false,
      hasVerifiedStableTestAttr: false,
      anchorsTextDerived: true,
    }),
    element({ qualityName: true, hasVerifiedStableTestAttr: false }),
  ];

  it("ignores text-derived anchors for a single-locale application", () => {
    const d6 = measureSemantics(elements, false);
    // 0.4·0.6 + 0.4·0.4 + 0.2·(1 − 0)
    expect(d6.components).toEqual({
      name: 0.6,
      stableAnchor: 0.4,
      textDerivedAnchors: null,
    });
    expect(d6.value).toBeCloseTo(60, 10);
  });

  it("counts λ for a multi-locale application", () => {
    const d6 = measureSemantics(elements, true);
    // 0.4·0.6 + 0.4·0.4 + 0.2·(1 − 0.4)
    expect(d6.components?.textDerivedAnchors).toBe(0.4);
    expect(d6.value).toBeCloseTo(52, 10);
  });

  it("treats an R5 run as multi-locale even without the SE tick", () => {
    expect(isMultiLocale([state()], {})).toBe(false);
    expect(isMultiLocale([state()], { multiLocale: true })).toBe(true);
    expect(
      isMultiLocale([state({ runTypes: ["initial", "second-locale"] })]),
    ).toBe(true);
  });
});
