import { describe, expect, it } from "vitest";
import { element, state } from "./__tests__/fixtures";
import {
  effortHours,
  estimateEffort,
  isResidualElement,
  recomputeEffort,
} from "./effort";
import { resolveReadinessThresholds } from "./thresholds";
import type { ReadinessGateResult, ReplayVerdict } from "./types";

const fresh = (verdict: ReplayVerdict) => [
  { runType: "fresh-document" as const, verdict },
];

describe("isResidualElement (4.11)", () => {
  it.each<[string, Parameters<typeof element>[0], boolean]>([
    ["q just below 0.45", { selector: { q: 0.44 } }, true],
    ["q at 0.45", { selector: { q: 0.45 } }, false],
    [
      "an AMBIGUOUS pair (credit 0.25) despite q = 1",
      { replays: fresh("AMBIGUOUS") },
      true,
    ],
    [
      "a POSITIONAL_STABLE pair (credit 0.5)",
      { replays: fresh("POSITIONAL_STABLE") },
      false,
    ],
    [
      "one weak pair among strong ones",
      {
        replays: [
          ...fresh("DIRECT_STABLE"),
          { runType: "next-build", verdict: "NOT_RESOLVED" },
        ],
      },
      true,
    ],
    [
      "only ABSENT and repeat pairs",
      {
        replays: [
          ...fresh("ABSENT"),
          { runType: "repeat", verdict: "WRONG_TARGET" },
        ],
      },
      false,
    ],
  ])("%s → %s", (_label, overrides, residual) => {
    expect(isResidualElement(element(overrides))).toBe(residual);
  });
});

describe("estimateEffort", () => {
  const blocked: ReadinessGateResult = {
    id: "G1",
    triggered: true,
    status: "triggered",
    evidence: { count: 1 },
    affectedStates: ["s2", "s3"],
  };
  const elements = [
    ...Array.from({ length: 5 }, (_, i) =>
      element({ key: `low${i}`, stateKey: "s1", selector: { q: 0.2 } }),
    ),
    element({ key: "amb", stateKey: "s2", replays: fresh("AMBIGUOUS") }),
    element({ key: "wrong", stateKey: "s2", replays: fresh("WRONG_TARGET") }),
    element({ key: "good", stateKey: "s1" }),
  ];
  const states = [state({ stateKey: "s1" }), state({ stateKey: "s2" })];

  it("is (residual × 10 + gated states × 120) / 60 hours, to one decimal", () => {
    const effort = estimateEffort(elements, states, [blocked]);
    // (7 × 10 + 2 × 120) / 60 = 5.1666…
    expect(effort).toMatchObject({
      hours: 5.2,
      residualElements: 7,
      gatedStates: 2,
      minutesPerElement: 10,
      minutesPerGate: 120,
    });
    expect(effort.perState).toEqual([
      {
        stateKey: "s1",
        residualElements: ["low0", "low1", "low2", "low3", "low4"],
        gated: false,
      },
      { stateKey: "s2", residualElements: ["amb", "wrong"], gated: true },
      { stateKey: "s3", residualElements: [], gated: true },
    ]);
  });

  it("uses the edited minutes and ignores gates that did not trigger", () => {
    const { values } = resolveReadinessThresholds({
      effortMinutesPerElement: 20,
      effortMinutesPerGate: 60,
    });
    const clear: ReadinessGateResult = {
      ...blocked,
      id: "G4",
      triggered: false,
      status: "clear",
    };
    const effort = estimateEffort(elements, states, [blocked, clear], values);
    // (7 × 20 + 2 × 60) / 60 = 4.333…
    expect(effort.hours).toBe(4.3);
    expect(effort.gatedStates).toBe(2);
  });
});

describe("recomputeEffort (editable minutes)", () => {
  const base = estimateEffort(
    [
      element({ selector: { q: 0.2 } }),
      element({ key: "b", selector: { q: 0.3 } }),
    ],
    [state()],
    [],
  );

  it("recomputes hours with the SE's minutes", () => {
    expect(base.hours).toBe(effortHours(2, 0, 10, 120));
    const edited = recomputeEffort(base, { perElement: 30 });
    expect(edited).toMatchObject({ minutesPerElement: 30, hours: 1 });
    expect(
      recomputeEffort({ ...base, gatedStates: 1 }, { perGate: 60 }).hours,
    ).toBe(effortHours(2, 1, 10, 60));
  });

  it("keeps the estimate's minutes for invalid input", () => {
    expect(
      recomputeEffort(base, { perElement: -1, perGate: Number.NaN }),
    ).toEqual(base);
  });
});
