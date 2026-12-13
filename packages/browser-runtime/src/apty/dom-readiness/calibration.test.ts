import { describe, expect, it } from "vitest";
import { SYNTHETIC_CALIBRATION } from "./calibration";
import { READINESS_THRESHOLDS } from "./thresholds";

describe("SYNTHETIC_CALIBRATION", () => {
  it("is labelled synthetic and its fitted weights sum to 100", () => {
    expect(SYNTHETIC_CALIBRATION.source).toBe("synthetic");
    const weights = Object.values(SYNTHETIC_CALIBRATION.weights);
    expect(weights).toHaveLength(SYNTHETIC_CALIBRATION.dimensions.length);
    expect(weights.reduce((sum, w) => sum + w, 0)).toBe(100);
  });

  it("names only registry weights, each inside its registry bounds", () => {
    for (const [id, value] of Object.entries(SYNTHETIC_CALIBRATION.weights)) {
      const entry = READINESS_THRESHOLDS.find((e) => e.id === id);
      expect(entry?.note, id).toMatch(/^D\d weight$/);
      expect(value).toBeGreaterThanOrEqual(entry!.min);
      expect(value).toBeLessThanOrEqual(entry!.max);
    }
  });
});
