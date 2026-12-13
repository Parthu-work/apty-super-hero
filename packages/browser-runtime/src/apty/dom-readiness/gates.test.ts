import { describe, expect, it } from "vitest";
import { element, reach, state } from "./__tests__/fixtures";
import {
  canvasGate,
  closedShadowGate,
  cspGate,
  evaluateGates,
  gatedStates,
  unreachableFrameGate,
  wrongTargetGate,
} from "./gates";
import { measurePersistence } from "./metrics";
import type { ReplayPair } from "./types";

describe("G1 closed shadow", () => {
  it("triggers on a target in E inside a closed shadow root", () => {
    const g1 = closedShadowGate(
      [
        element({ stateKey: "s2", reach: reach({ shadow: "closed" }) }),
        element({ reach: reach({ shadow: "open" }) }),
      ],
      {},
    );
    expect(g1).toMatchObject({
      triggered: true,
      status: "triggered",
      evidence: { count: 1 },
      affectedStates: ["s2"],
    });
  });

  it("triggers on targets reported behind a closed host the collector could not enter", () => {
    const g1 = closedShadowGate([], {
      closedShadowHosts: [
        { stateKey: "s3", frameKey: "top", targets: 2 },
        { stateKey: "s4", frameKey: "top", targets: 0 },
      ],
    });
    expect(g1.evidence.count).toBe(2);
    expect(g1.affectedStates).toEqual(["s3"]);
  });

  it("is clear with open shadow roots only", () => {
    const g1 = closedShadowGate(
      [element({ reach: reach({ shadow: "open" }) })],
      {},
    );
    expect(g1).toMatchObject({
      triggered: false,
      status: "clear",
      affectedStates: [],
    });
  });
});

describe("G2 unreachable frame", () => {
  const crossOrigin = element({
    stateKey: "s1",
    frameKey: "billing",
    reach: reach({ frameCrossOrigin: true }),
  });

  it("is clear in extension mode", () => {
    expect(unreachableFrameGate([crossOrigin], {}).status).toBe("clear");
  });

  it("triggers in injected mode, counting distinct frames from elements and frame facts", () => {
    const g2 = unreachableFrameGate(
      [crossOrigin, { ...crossOrigin, key: "other" }],
      {
        deploymentMode: "injected",
        applicationFrames: [
          {
            stateKey: "s1",
            frameKey: "billing",
            crossOrigin: true,
            hasAptyScript: false,
          },
          {
            stateKey: "s5",
            frameKey: "report",
            crossOrigin: true,
            hasAptyScript: false,
          },
          {
            stateKey: "s6",
            frameKey: "ok",
            crossOrigin: true,
            hasAptyScript: true,
          },
        ],
      },
    );
    expect(g2.triggered).toBe(true);
    expect(g2.evidence.count).toBe(2);
    expect(g2.affectedStates).toEqual(["s1", "s5"]);
  });

  it("is clear in injected mode when the frame's origin has Apty's script", () => {
    const g2 = unreachableFrameGate(
      [
        element({
          reach: reach({ frameCrossOrigin: true, frameHasAptyScript: true }),
        }),
      ],
      { deploymentMode: "injected" },
    );
    expect(g2.triggered).toBe(false);
  });
});

describe("G3 CSP", () => {
  const states = [state({ stateKey: "s1" }), state({ stateKey: "s2" })];

  it("blocks every state when script-src does not allow the Apty host", () => {
    const g3 = cspGate(states, {
      csp: { status: "blocks", source: "network" },
    });
    expect(g3).toMatchObject({
      triggered: true,
      evidence: { count: 1, source: "network" },
      affectedStates: ["s1", "s2"],
    });
  });

  it("is clear when allowed and unverified when no header or meta was read", () => {
    expect(
      cspGate(states, { csp: { status: "allows", source: "meta" } }).status,
    ).toBe("clear");
    const unverified = cspGate(states, {});
    expect(unverified).toMatchObject({
      triggered: false,
      status: "unverified",
    });
  });
});

describe("G4 canvas", () => {
  const canvas = {
    stateKey: "s1",
    frameKey: "top",
    viewportShare: 0.3,
    pointerListeners: true,
    domControlsOver: false,
  };

  it("triggers at 30% of the viewport with pointer listeners and no DOM controls over it", () => {
    expect(canvasGate({ canvases: [canvas] })).toMatchObject({
      triggered: true,
      affectedStates: ["s1"],
    });
  });

  it.each([
    ["below 30%", { viewportShare: 0.29 }],
    ["without pointer listeners", { pointerListeners: false }],
    ["with DOM controls over it", { domControlsOver: true }],
  ])("is clear %s", (_label, change) => {
    expect(canvasGate({ canvases: [{ ...canvas, ...change }] }).triggered).toBe(
      false,
    );
  });
});

describe("G5 wrong target", () => {
  const pairs = (total: number, wrong: number) =>
    Array.from({ length: total }, (_, i) =>
      element({
        key: `e${i}`,
        stateKey: i < wrong ? "s9" : "s1",
        replays: [
          {
            runType: "fresh-document",
            verdict: i < wrong ? "WRONG_TARGET" : "DIRECT_STABLE",
          } satisfies ReplayPair,
        ],
      }),
    );

  it("stays clear at exactly 2% of measured pairs", () => {
    const g5 = wrongTargetGate(measurePersistence(pairs(50, 1)));
    expect(g5).toMatchObject({
      triggered: false,
      evidence: { count: 1, total: 50, share: 0.02 },
    });
  });

  it("triggers above 2%, naming the states with a wrong target", () => {
    const g5 = wrongTargetGate(measurePersistence(pairs(50, 2)));
    expect(g5.triggered).toBe(true);
    expect(g5.evidence.share).toBe(0.04);
    expect(g5.affectedStates).toEqual(["s9"]);
  });

  it("is unverified with no measured pair", () => {
    expect(wrongTargetGate(measurePersistence([])).status).toBe("unverified");
  });
});

describe("evaluateGates", () => {
  it("returns G1–G5 in order and the union of states under a triggered gate", () => {
    const elements = [
      element({ stateKey: "s2", reach: reach({ shadow: "closed" }) }),
    ];
    const states = [state({ stateKey: "s1" }), state({ stateKey: "s2" })];
    const gates = evaluateGates(
      elements,
      states,
      { csp: { status: "blocks" } },
      measurePersistence(elements),
    );
    expect(gates.map((g) => g.id)).toEqual(["G1", "G2", "G3", "G4", "G5"]);
    expect(gatedStates(gates)).toEqual(["s1", "s2"]);
  });
});
