import { describe, expect, it } from "vitest";
import { DEFAULT_FRAME_ACCESSIBILITY } from "../dom-health-scoring";
import { state } from "./__tests__/fixtures";
import {
  assessReadinessConfidence,
  readinessEvidenceState,
} from "./confidence";
import type { ReadinessAppFacts, StateInput } from "./types";

const HIGH_STATES: StateInput[] = [
  state({
    stateKey: "s1",
    runTypes: ["initial", "fresh-document", "sibling-record"],
  }),
  state({
    stateKey: "s2",
    runTypes: ["initial", "fresh-document", "new-session"],
  }),
  state({ stateKey: "s3", runTypes: ["initial", "fresh-document"] }),
];
const HIGH_APP: ReadinessAppFacts = { coverageChecklistAnswered: 0.7 };

describe("assessReadinessConfidence (4.10)", () => {
  it("is HIGH when every criterion is met at its threshold", () => {
    const confidence = assessReadinessConfidence(HIGH_STATES, 50, HIGH_APP);
    expect(confidence).toEqual({
      level: "HIGH",
      uncapped: "HIGH",
      unmet: [],
      caps: [],
    });
  });

  it.each<[string, StateInput[], number, ReadinessAppFacts, string]>([
    ["two states", HIGH_STATES.slice(0, 2), 50, HIGH_APP, "min-states"],
    [
      "a state without a fresh-document run",
      [
        ...HIGH_STATES.slice(0, 2),
        state({ stateKey: "s3", runTypes: ["initial"] }),
      ],
      50,
      HIGH_APP,
      "fresh-document-on-all-states",
    ],
    [
      "sibling or session runs on 1 of 3 states",
      [HIGH_STATES[0]!, state({ stateKey: "s2" }), state({ stateKey: "s3" })],
      50,
      HIGH_APP,
      "sibling-or-session-share",
    ],
    ["49 elements", HIGH_STATES, 49, HIGH_APP, "min-elements"],
    [
      "an unread frame",
      HIGH_STATES,
      50,
      {
        ...HIGH_APP,
        frames: {
          ...DEFAULT_FRAME_ACCESSIBILITY,
          framesTotal: 2,
          framesFailed: 1,
        },
      },
      "all-frames-read",
    ],
    [
      "a checklist answered below 70%",
      HIGH_STATES,
      50,
      { coverageChecklistAnswered: 0.69 },
      "coverage-checklist",
    ],
    ["no checklist", HIGH_STATES, 50, {}, "coverage-checklist"],
    [
      "a partial run",
      HIGH_STATES,
      50,
      { ...HIGH_APP, partial: true },
      "run-complete",
    ],
  ])("drops to MEDIUM with %s", (_label, states, elements, app, unmet) => {
    const confidence = assessReadinessConfidence(states, elements, app);
    expect(confidence.level).toBe("MEDIUM");
    expect(confidence.unmet).toEqual([unmet]);
  });

  it("is MEDIUM with one fresh-document state and 10 elements, LOW below either", () => {
    const one = [state({ runTypes: ["initial", "fresh-document"] })];
    expect(assessReadinessConfidence(one, 10).level).toBe("MEDIUM");
    expect(assessReadinessConfidence(one, 9).level).toBe("LOW");
    const noFresh = [state({ runTypes: ["initial", "repeat"] })];
    expect(assessReadinessConfidence(noFresh, 500).level).toBe("LOW");
  });

  it("caps HIGH at MEDIUM for a budget-partial frame or a non-standard viewport", () => {
    const budget = assessReadinessConfidence(HIGH_STATES, 50, {
      ...HIGH_APP,
      budgetPartialFrames: 1,
    });
    expect(budget).toMatchObject({
      level: "MEDIUM",
      uncapped: "HIGH",
      unmet: [],
    });
    const viewport = assessReadinessConfidence(HIGH_STATES, 50, {
      ...HIGH_APP,
      nonStandardViewport: true,
    });
    expect(viewport.level).toBe("MEDIUM");
    expect(viewport.caps).toEqual([
      { cap: "MEDIUM", reason: "non-standard viewport" },
    ]);
  });

  it("carries existing caps through and never raises a level", () => {
    const routeCap = {
      cap: "LOW" as const,
      reason: "route keys are low confidence",
    };
    expect(
      assessReadinessConfidence(HIGH_STATES, 50, {
        ...HIGH_APP,
        confidenceCaps: [routeCap],
      }),
    ).toMatchObject({ level: "LOW", caps: [routeCap] });
    expect(
      assessReadinessConfidence([state()], 2, { budgetPartialFrames: 3 }).level,
    ).toBe("LOW");
  });
});

describe("readinessEvidenceState", () => {
  it("keeps the dom-health evidence states and turns a scorable run without D1 into PARTIAL_EVIDENCE", () => {
    expect(readinessEvidenceState(5, DEFAULT_FRAME_ACCESSIBILITY, true)).toBe(
      "HEALTHY_EVIDENCE",
    );
    expect(readinessEvidenceState(5, DEFAULT_FRAME_ACCESSIBILITY, false)).toBe(
      "PARTIAL_EVIDENCE",
    );
    expect(readinessEvidenceState(0, DEFAULT_FRAME_ACCESSIBILITY, false)).toBe(
      "NO_EVIDENCE",
    );
    expect(
      readinessEvidenceState(
        5,
        {
          ...DEFAULT_FRAME_ACCESSIBILITY,
          framesAccessible: 0,
          framesFailed: 1,
        },
        true,
      ),
    ).toBe("FAILED");
  });
});
