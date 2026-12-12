import { describe, expect, it } from "vitest";
import {
  DEFAULT_READINESS_THRESHOLDS,
  READINESS_THRESHOLDS,
  resolveReadinessThresholds,
} from "./thresholds";

describe("READINESS_THRESHOLDS", () => {
  it("flags every coefficient unverified, from the design, with its default inside its bounds", () => {
    const ids = READINESS_THRESHOLDS.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const entry of READINESS_THRESHOLDS) {
      expect(entry.verified).toBe(false);
      expect(entry.source).toBe("design");
      expect(entry.default).toBeGreaterThanOrEqual(entry.min);
      expect(entry.default).toBeLessThanOrEqual(entry.max);
    }
  });

  it("holds the design's weights, α and component weights", () => {
    const v = DEFAULT_READINESS_THRESHOLDS;
    expect([
      v.weightPersistence,
      v.weightAnchorQuality,
      v.weightReachability,
      v.weightScreenIdentifiability,
      v.weightInteraction,
      v.weightSemantics,
    ]).toEqual([30, 25, 15, 10, 10, 10]);
    expect([
      v.alphaFreshDocument,
      v.alphaSiblingRecord,
      v.alphaNewSession,
      v.alphaNextBuild,
    ]).toEqual([0.35, 0.25, 0.25, 0.15]);
    expect([
      v.interactionWeightHitTest,
      v.interactionWeightReady,
      v.interactionWeightNoise,
    ]).toEqual([0.6, 0.25, 0.15]);
    expect([
      v.semanticsWeightName,
      v.semanticsWeightStableAnchor,
      v.semanticsWeightLocale,
    ]).toEqual([0.4, 0.4, 0.2]);
  });
});

describe("resolveReadinessThresholds", () => {
  it("applies an in-range override and lists it with its default", () => {
    const resolved = resolveReadinessThresholds({
      effortMinutesPerElement: 15,
    });
    expect(resolved.values.effortMinutesPerElement).toBe(15);
    expect(resolved.active).toEqual([
      { id: "effortMinutesPerElement", value: 15, default: 10 },
    ]);
    expect(resolved.rejected).toEqual([]);
  });

  it("rejects unknown ids, non-numbers and out-of-bounds values, keeping the default", () => {
    const resolved = resolveReadinessThresholds({
      nope: 1,
      gateWrongTargetShare: "0.1",
      gateCanvasViewportShare: 1.5,
      busyDivisor: Number.NaN,
    });
    expect(resolved.active).toEqual([]);
    expect(resolved.values).toEqual(DEFAULT_READINESS_THRESHOLDS);
    expect(resolved.rejected).toEqual([
      { id: "nope", value: 1, reason: "unknown threshold" },
      { id: "gateWrongTargetShare", value: "0.1", reason: "not a number" },
      { id: "gateCanvasViewportShare", value: 1.5, reason: "outside 0–1" },
      { id: "busyDivisor", value: Number.NaN, reason: "not a number" },
    ]);
  });

  it("accepts dimension weights that still sum to 100", () => {
    const resolved = resolveReadinessThresholds({
      weightPersistence: 40,
      weightAnchorQuality: 15,
    });
    expect(resolved.rejected).toEqual([]);
    expect(resolved.values.weightPersistence).toBe(40);
    expect(resolved.values.weightAnchorQuality).toBe(15);
  });

  it("rejects and reverts every override in a group that breaks its cross-field rule", () => {
    const resolved = resolveReadinessThresholds({
      weightPersistence: 40,
      readyFullScoreMs: 6000,
      gradeGood: 95,
      effortMinutesPerGate: 60,
    });
    expect(resolved.values.weightPersistence).toBe(30);
    expect(resolved.values.readyFullScoreMs).toBe(1000);
    expect(resolved.values.gradeGood).toBe(80);
    expect(resolved.active).toEqual([
      { id: "effortMinutesPerGate", value: 60, default: 120 },
    ]);
    expect(resolved.rejected.map(({ id, reason }) => ({ id, reason }))).toEqual(
      [
        {
          id: "weightPersistence",
          reason: "dimension weights must sum to 100",
        },
        {
          id: "readyFullScoreMs",
          reason: "readyFullScoreMs must be below readyZeroScoreMs",
        },
        { id: "gradeGood", reason: "grade bands must descend" },
      ],
    );
  });
});
