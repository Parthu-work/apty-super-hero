import type { CaptureFacts } from "@apty/dom-snapshot";
import { describe, expect, it } from "vitest";
import type { ElementProbe } from "../element-probe.js";
import { captureFinding, studioSideOnly } from "./studio-capture.js";
import type { GateResult } from "./types.js";

const row = (
  reason: string,
  status: GateResult["status"] = "pass",
  id = "capture",
): GateResult =>
  ({
    id,
    status,
    reason,
    ruleId: "CAP-01",
    params: {},
  }) as unknown as GateResult;

const part = (...gates: GateResult[]) => ({ gates, causes: [] });

describe("studioSideOnly", () => {
  it("hands over to Studio only when every element read for capture has a steady selector", () => {
    expect(studioSideOnly([part(row("captureStable"))])).toBe(true);
    expect(
      studioSideOnly([
        part(row("captureStable")),
        part(row("captureNotRead", "unknown")),
      ]),
    ).toBe(false);
    expect(
      studioSideOnly([
        part(row("captureStable")),
        part(row("capturePositional", "info")),
      ]),
    ).toBe(false);
  });

  it("does not hand over with a cause or candidate anywhere, or with no element read for capture", () => {
    const cause = { ruleId: "SEL-08" } as never;
    expect(
      studioSideOnly([
        part(row("captureStable")),
        { gates: [row("severalMatches", "fail", "lookup")], causes: [cause] },
      ]),
    ).toBe(false);
    expect(
      studioSideOnly([
        { gates: [row("captureStable")], causes: [], candidates: [cause] },
      ]),
    ).toBe(false);
    expect(studioSideOnly([part(row("oneMatch", "pass", "lookup"))])).toBe(
      false,
    );
  });
});

/** One answered top frame whose element has these capture facts. */
const probeWith = (reach: Partial<CaptureFacts["reach"]>): ElementProbe =>
  ({
    ok: true,
    frames: [
      {
        depth: 0,
        sameOriginAsTop: true,
        answered: true,
        test: {
          matchCount: 1,
          capture: {
            positional: false,
            bareAttribute: false,
            levels: 1,
            sameAsStored: null,
            digitIdSkipped: false,
            ignoreRemoves: null,
            reach: {
              drawing: null,
              aptyUi: false,
              noInputField: false,
              cssHidden: false,
              hitPoints: 9,
              coveredBy: null,
              coverFixed: false,
              pickPoints: 9,
              pickedInstead: null,
              aboveHighlight: null,
              topLayer: false,
              ...reach,
            },
          },
        },
      },
    ],
  }) as unknown as ElementProbe;

const context = {
  identificationType: "CSS",
  screenTokens: false,
  replayGaps: [],
};
const reachOf = (reach: Partial<CaptureFacts["reach"]>, skipsHitTest = false) =>
  captureFinding("Step 2", { part: "step", n: 2 }, probeWith(reach), 0, {
    ...context,
    ...(skipsHitTest ? { skipsHitTest } : {}),
  });

describe("R1-m9: CAP-03 for a step that skips the player's visibility test, and a fixed cover", () => {
  it("makes covered and style-hidden info when the step shows outside the viewport", () => {
    for (const reach of [
      { hitPoints: 3, coveredBy: "div" },
      { cssHidden: true },
    ]) {
      const out = reachOf(reach, true);
      expect(out.causes).toEqual([]);
      expect(
        out.gates.find(
          (g) =>
            g.reason === "captureCovered" || g.reason === "captureCssHidden",
        ),
      ).toMatchObject({ status: "info" });
      expect(out.gates.some((g) => g.reason === "captureVisible")).toBe(false);
    }
  });

  it("makes a cover in a fixed or sticky layer a candidate, and any other cover a cause", () => {
    const fixed = reachOf({
      hitPoints: 3,
      coveredBy: "header",
      coverFixed: true,
    });
    expect(fixed.causes).toEqual([]);
    expect(fixed.candidates.map((c) => c.ruleId)).toEqual(["CAP-03"]);
    expect(fixed.gates.find((g) => g.reason === "captureCovered")?.status).toBe(
      "unknown",
    );
    const other = reachOf({ hitPoints: 3, coveredBy: "div" });
    expect(other.causes.map((c) => c.ruleId)).toEqual(["CAP-03"]);
  });
});
