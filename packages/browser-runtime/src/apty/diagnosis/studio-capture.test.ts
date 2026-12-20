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
    expect(
      studioSideOnly([part(row("captureStable"), row("capturePicks", "info"))]),
    ).toBe(true);
    // R2-M8: no click on the element picks it, so the page is not cleared.
    expect(studioSideOnly([part(row("captureStable"))])).toBe(false);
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
const probeWith = (
  reach: Partial<CaptureFacts["reach"]>,
  selector: Partial<Omit<CaptureFacts, "reach">> = {},
): ElementProbe =>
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
            ...selector,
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

describe("R2 nit (coverage): an element in the top layer gets the behind-layer note", () => {
  it("names the modal dialog, popover or full-screen view", () => {
    const row = reachOf({ topLayer: true }).gates.find(
      (g) => g.reason === "captureBehindLayer",
    );
    expect(row?.detail).toContain(
      "a modal dialog, popover or full-screen view, which paints above any page layer",
    );
  });
});

describe("R2 nit: the fix for clicks that land elsewhere follows where they land", () => {
  it.each([
    ["inside", "Expand"],
    ["parent", "Narrow"],
    ["over", "Close or move what sits over the element"],
  ] as const)("%s", (relation, words) => {
    const out = reachOf({
      pickPoints: 0,
      pickedInstead: { tag: "span", relation },
    });
    expect(out.candidates[0]?.fix).toContain(words);
    if (relation === "over") {
      expect(out.candidates[0]?.fix).not.toMatch(/Expand|Narrow/);
    }
  });
});

describe("R2-m8: no hand-over to Studio when the element is covered or hidden, even as info", () => {
  it("keeps CAP-07 back when a step that skips the hit test is covered at 6 of 9 points", () => {
    const covered = reachOf({ hitPoints: 3, coveredBy: "div" }, true);
    expect(
      covered.gates.find((g) => g.reason === "captureCovered")?.status,
    ).toBe("info");
    expect(
      studioSideOnly([
        {
          ...covered,
          gates: [
            ...covered.gates,
            { id: "capture", status: "pass", reason: "captureStable" } as never,
          ],
        },
      ]),
    ).toBe(false);
  });
});

describe("R2-M8: clicks that land on Apty's own UI", () => {
  it("fails when every click lands on it, is a candidate when some do, and never hands over to Studio then", () => {
    const all = reachOf({
      pickPoints: 0,
      droppedPoints: 9,
      droppedOn: "apty-content-items",
    });
    expect(
      all.gates.find((g) => g.reason === "captureAptyUiCover"),
    ).toMatchObject({ status: "fail", params: { on: "apty-content-items" } });
    expect(all.causes.map((c) => c.ruleId)).toEqual(["CAP-03"]);
    expect(all.gates.some((g) => g.reason === "capturePicks")).toBe(false);
    expect(studioSideOnly([all])).toBe(false);

    const some = reachOf({
      pickPoints: 5,
      droppedPoints: 4,
      droppedOn: "apty-studio-extension",
    });
    expect(
      some.gates.find((g) => g.reason === "captureAptyUiCover")?.status,
    ).toBe("unknown");
    expect(some.candidates.map((c) => c.ruleId)).toEqual(["CAP-03"]);
  });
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

describe("R1-C: each CAP row from its facts", () => {
  const run = (
    reach: Partial<CaptureFacts["reach"]>,
    selector: Partial<Omit<CaptureFacts, "reach">> = {},
  ) =>
    captureFinding(
      "Step 2",
      { part: "step", n: 2 },
      probeWith(reach, selector),
      0,
      context,
    );

  it.each([
    ["captureAptyUi", { aptyUi: true }, {}, "fail", "cause"],
    ["captureNoInputField", { noInputField: true }, {}, "fail", "cause"],
    ["captureCssHidden", { cssHidden: true }, {}, "fail", "cause"],
    ["captureCovered", { hitPoints: 3, coveredBy: "div" }, {}, "fail", "cause"],
    ["captureDrawing", { drawing: "svg" }, {}, "info", "none"],
    ["captureBehindLayer", { aboveHighlight: 2147483647 }, {}, "info", "none"],
    ["captureBehindLayer", { topLayer: true }, {}, "info", "none"],
    ["captureDigitId", {}, { digitIdSkipped: true }, "info", "none"],
    ["captureBareAttribute", {}, { bareAttribute: true }, "info", "none"],
    [
      "captureIgnoreRemoves",
      {},
      { ignoreRemoves: { attribute: "data-id", dynamic: false } },
      "unknown",
      "candidate",
    ],
    ["captureSame", {}, { sameAsStored: true }, "pass", "none"],
  ] as const)("%s", (reason, reach, selector, status, kind) => {
    const out = run(reach, selector);
    expect(out.gates.find((g) => g.reason === reason)?.status).toBe(status);
    const listed = (list: { ruleId: string }[]) => list.length > 0;
    expect(listed(out.causes)).toBe(kind === "cause");
    expect(listed(out.candidates)).toBe(kind === "candidate");
  });
});
