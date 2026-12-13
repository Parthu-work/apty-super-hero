import { describe, expect, it, vi } from "vitest";
import type { ReplayVerdict } from "../dom-readiness/types";
import { outcomeChange, selectRules } from "./select-rules";
import type {
  CombinedOutcomeRow,
  ConfigOutcome,
  ElementVerdictRow,
} from "./types";

function out(verdict: ReplayVerdict | ReplayVerdict[], q = 1): ConfigOutcome {
  return {
    verdicts: Array.isArray(verdict) ? verdict : [verdict],
    selector: { q },
  };
}

const BROKEN = out("WRONG_TARGET");
const FIXED = out("DIRECT_STABLE");

function row(
  key: string,
  byConfig: Record<string, ConfigOutcome>,
  stateKey = "s1",
): ElementVerdictRow {
  return { stateKey, key, byConfig };
}

/** n elements broken under B and fixed under `configId`. */
function rescues(configId: string, n: number, prefix = configId) {
  return Array.from({ length: n }, (_, i) =>
    row(`${prefix}-rescued-${i}`, { B: BROKEN, [configId]: FIXED }),
  );
}

function harms(configId: string, n: number, prefix = configId) {
  return Array.from({ length: n }, (_, i) =>
    row(`${prefix}-harmed-${i}`, { B: FIXED, [configId]: BROKEN }),
  );
}

const tests = (...ids: string[]) =>
  ids.map((ruleId) => ({ ruleId, configId: `B+${ruleId}` }));

describe("outcomeChange", () => {
  it("compares the weakest non-ABSENT credit and q, and can rise and fall at once", () => {
    expect(
      outcomeChange(
        out(["ABSENT", "WRONG_TARGET"]),
        out(["ABSENT", "DIRECT_STABLE"]),
      ),
    ).toEqual({ rises: true, falls: false });
    expect(outcomeChange(out("ABSENT"), out("ABSENT", 0.2))).toEqual({
      rises: false,
      falls: true,
    });
    expect(
      outcomeChange(out("AMBIGUOUS", 1), out("DIRECT_STABLE", 0.35)),
    ).toEqual({
      rises: true,
      falls: true,
    });
    expect(
      outcomeChange(
        out(["DIRECT_STABLE", "WRONG_TARGET"]),
        out("RECOVERED_STABLE"),
      ),
    ).toEqual({ rises: true, falls: false });
  });
});

describe("selectRules", () => {
  it("compares q only where both selections find the element (D-DR12)", () => {
    const perLoadId = out("NOT_RESOLVED", 1);
    const positional = out("POSITIONAL_STABLE", 0.2);
    expect(outcomeChange(perLoadId, positional)).toEqual({
      rises: true,
      falls: false,
    });
    expect(outcomeChange(positional, perLoadId)).toEqual({
      rises: false,
      falls: true,
    });
    expect(
      outcomeChange(out("DIRECT_STABLE", 1), out("POSITIONAL_STABLE", 0.2)),
    ).toEqual({ rises: false, falls: true });
  });

  it("accepts a rule whose only effect is to rescue per-load ids by position", () => {
    const rows = Array.from({ length: 3 }, (_, i) =>
      row(`r${i}`, {
        B: out("NOT_RESOLVED", 1),
        "B+k": out("POSITIONAL_STABLE", 0.2),
      }),
    );
    const result = selectRules({ baselineId: "B", rows, tests: tests("k") });
    expect(result.rules[0]).toMatchObject({
      status: "accepted",
      rescued: 3,
      harmed: 0,
    });
  });

  it("classifies each rule by rescued and harmed", () => {
    const rows = [
      ...rescues("B+acc", 2),
      ...rescues("B+rev", 3),
      ...harms("B+rev", 1),
      ...rescues("B+rej", 2),
      ...harms("B+rej", 1),
      ...harms("B+hurt", 1),
      row("same", { B: FIXED, "B+none": FIXED }),
    ];
    const result = selectRules({
      baselineId: "B",
      rows,
      tests: tests("acc", "rev", "rej", "hurt", "none", "late"),
      notVerified: ["late"],
    });

    expect(
      result.rules.map(({ ruleId, status, rescued, harmed, reason }) => ({
        ruleId,
        status,
        rescued,
        harmed,
        reason,
      })),
    ).toEqual([
      {
        ruleId: "acc",
        status: "accepted",
        rescued: 2,
        harmed: 0,
        reason: undefined,
      },
      {
        ruleId: "hurt",
        status: "rejected",
        rescued: 0,
        harmed: 1,
        reason: "harm-only",
      },
      {
        ruleId: "late",
        status: "not-verified",
        rescued: 0,
        harmed: 0,
        reason: "budget",
      },
      {
        ruleId: "none",
        status: "rejected",
        rescued: 0,
        harmed: 0,
        reason: "no-effect",
      },
      {
        ruleId: "rej",
        status: "rejected",
        rescued: 2,
        harmed: 1,
        reason: "harm-outweighs-rescue",
      },
      {
        ruleId: "rev",
        status: "review",
        rescued: 3,
        harmed: 1,
        reason: undefined,
      },
    ]);
    expect(result.accepted).toEqual(["acc"]);
    expect(result.partial).toBe(true);
    expect(result.combined).toEqual({ passes: [], settled: null });
  });

  it("treats a config missing from a row as the Baseline and lists the states a rule touched", () => {
    const rows = [
      row("e1", { B: BROKEN, "B+a": FIXED }, "s2"),
      row("e2", { B: BROKEN }, "s1"),
      row("e3", { B: FIXED, "B+a": FIXED }, "s1"),
    ];
    const [a] = selectRules({ baselineId: "B", rows, tests: tests("a") }).rules;

    expect(a).toMatchObject({ rescued: 1, harmed: 0, states: ["s1", "s2"] });
  });

  it("drops exactly the weakest accepted rule when the combined set harms, then settles", () => {
    const rows = [
      ...rescues("B+a", 3),
      ...rescues("B+b", 1),
      ...rescues("B+c", 1),
      row("shared", { B: FIXED }),
    ];
    const harmWithB = (ids: readonly string[]): CombinedOutcomeRow[] =>
      ids.includes("b")
        ? [{ stateKey: "s1", key: "shared", outcome: BROKEN }]
        : [{ stateKey: "s1", key: "shared", outcome: FIXED }];
    const result = selectRules({
      baselineId: "B",
      rows,
      tests: tests("c", "b", "a"),
      evaluateCombined: harmWithB,
    });

    expect(result.combined).toEqual({
      passes: [
        { ruleIds: ["a", "b", "c"], harmed: 1, dropped: "b" },
        { ruleIds: ["a", "c"], harmed: 0 },
      ],
      settled: true,
    });
    expect(result.accepted).toEqual(["a", "c"]);
    expect(result.rules.find((r) => r.ruleId === "b")).toMatchObject({
      status: "review",
      reason: "combined-harm",
      rescued: 1,
      harmed: 0,
    });
  });

  it("stops after two passes even if the combination still harms", () => {
    const rows = [
      ...rescues("B+a", 3),
      ...rescues("B+b", 2),
      ...rescues("B+c", 1),
      row("x", { B: FIXED }),
    ];
    const evaluate = vi.fn(() => [
      { stateKey: "s1", key: "x", outcome: out("NOT_RESOLVED") },
    ]);
    const result = selectRules({
      baselineId: "B",
      rows,
      tests: tests("a", "b", "c"),
      evaluateCombined: evaluate,
    });

    expect(evaluate).toHaveBeenCalledTimes(2);
    expect(result.combined.passes.map((p) => p.dropped)).toEqual(["c", "b"]);
    expect(result.combined.settled).toBe(false);
    expect(result.accepted).toEqual(["a"]);
  });

  it("breaks net-benefit ties by rule id in code-unit order, whatever the input order", () => {
    const rows = [
      ...rescues("B+a", 1),
      ...rescues("B+B", 1),
      row("x", { B: FIXED }),
    ];
    const harmful = () => [{ stateKey: "s1", key: "x", outcome: BROKEN }];
    const run = (ids: string[]) =>
      selectRules({
        baselineId: "B",
        rows,
        tests: tests(...ids),
        evaluateCombined: harmful,
        limits: { maxCombinedPasses: 1 },
      });

    expect(run(["a", "B"]).combined.passes[0]!.dropped).toBe("B");
    expect(run(["B", "a"])).toEqual(run(["a", "B"]));
  });
});
