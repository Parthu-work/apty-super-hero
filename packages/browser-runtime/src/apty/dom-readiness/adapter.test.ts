import type {
  ReadinessCaptureResult,
  ReadinessElementFacts,
  ReadinessReplayResult,
  VerifySelectionShape,
  VerifyVerdict,
} from "@apty/dom-snapshot";
import { describe, expect, it } from "vitest";
import {
  anchorsTextDerived,
  buildReadinessInputs,
  type ReadinessFrameEvidence,
  type ReadinessStateEvidence,
  readinessAppFacts,
} from "./adapter";
import { computeBaselineConfigured } from "./score";

const SHAPE: VerifySelectionShape = {
  levels: 1,
  leafConditions: 1,
  identityAttributeCount: 1,
  allLevelsAttributeAnchored: true,
  partial: null,
  hasHas: false,
  hasNth: false,
  tagOnly: false,
};

const NAV = { timeOrigin: 1, navigationType: "navigate" };

function facts(
  key: string,
  overrides: Partial<ReadinessElementFacts> = {},
): ReadinessElementFacts {
  return {
    key,
    ordinal: 0,
    importance: "control",
    visible: true,
    qualityName: true,
    shadow: "none",
    inert: false,
    ariaHiddenClickable: false,
    testAttribute: "",
    idHash: null,
    nameHash: null,
    ...overrides,
  };
}

function selection(
  selector: string,
  shape: Partial<VerifySelectionShape> = {},
) {
  return { selector, shape: { ...SHAPE, ...shape } };
}

function capture(
  elements: ReadinessElementFacts[],
  selections: ReadinessCaptureResult["selections"],
  selfVerdict: VerifyVerdict = "DIRECT_STABLE",
  overrides: Partial<ReadinessCaptureResult> = {},
): ReadinessCaptureResult {
  return {
    frameKey: "top",
    records: { count: elements.length, partial: false },
    elements,
    selections,
    selfReplays: selections.map(({ key, ordinal, byConfig }) => ({
      key,
      ordinal,
      byConfig: Object.fromEntries(
        Object.keys(byConfig).map((id) => [id, { verdict: selfVerdict }]),
      ),
    })),
    partial: false,
    counters: {
      elementsWalked: 10,
      selectorComputations: 2,
      configsChecked: 2,
    },
    closedShadowSuspects: 0,
    closedShadowTargets: 0,
    compileIssues: {},
    navigationFacts: NAV,
    ...overrides,
  };
}

function replay(
  verdicts: Array<[string, Record<string, VerifyVerdict>]>,
  elements: ReadinessElementFacts[],
): ReadinessReplayResult {
  return {
    frameKey: "top",
    replays: verdicts.map(([key, byConfig]) => ({
      key,
      ordinal: 0,
      byConfig: Object.fromEntries(
        Object.entries(byConfig).map(([id, verdict]) => [id, { verdict }]),
      ),
    })),
    elements,
    partial: false,
    plays: verdicts.length,
    navigationFacts: { timeOrigin: 2, navigationType: "reload" },
  };
}

function stateOf(
  frames: ReadinessFrameEvidence[],
  runTypes: ReadinessStateEvidence["runTypes"] = ["initial", "fresh-document"],
): ReadinessStateEvidence {
  return {
    stateKey: "/accounts",
    urlTemplate: "/accounts",
    routeConfidence: "high",
    mergedWithAnother: false,
    runTypes,
    readyMsSamples: [800],
    busyNonIgnorableCount: 0,
    frames,
  };
}

/** A per-load id under the Baseline that a proposal ignores, and a stable test-id button. */
function accountsFrame(): ReadinessFrameEvidence {
  const input = facts("k-input", { idHash: "id-a" });
  const save = facts("k-save", {
    testAttribute: "data-testid:h1",
    nameHash: "n-save",
  });
  return {
    frameKey: "top",
    crossOrigin: false,
    hasAptyScript: false,
    capture: capture(
      [input, save],
      [
        {
          key: "k-input",
          ordinal: 0,
          byConfig: {
            baseline: selection('input[id="input-7"]'),
            configured: selection('input[aria-label="Account"]'),
          },
        },
        {
          key: "k-save",
          ordinal: 0,
          byConfig: { baseline: selection('[data-testid="save"]') },
        },
      ],
    ),
    replays: [
      {
        runType: "fresh-document",
        result: replay(
          [
            [
              "k-input",
              { baseline: "NOT_RESOLVED", configured: "DIRECT_STABLE" },
            ],
            ["k-save", { baseline: "DIRECT_STABLE" }],
          ],
          [
            facts("k-input", { idHash: "id-b" }),
            facts("k-save", {
              testAttribute: "data-testid:h1",
              nameHash: "n-save",
            }),
          ],
        ),
      },
    ],
    facts: {
      navigationFacts: NAV,
      cspMeta: null,
      canvases: [
        {
          viewportShare: 0.5,
          hasPointerListener: true,
          domControlsOver: false,
        },
      ],
      hitTests: [{ key: "k-save", ordinal: 0, points: 9, reached: 9 }],
      hitTestsPartial: false,
    },
  };
}

describe("anchorsTextDerived", () => {
  it.each([
    ['input[aria-label="Name"]', true],
    ['button[title^="Save"]', true],
    ["input[placeholder='x']", true],
    ['img[alt="logo"]', true],
    ['input[value="Go"]', true],
    ['button:contains("Go")', true],
    ['button[data-testid="go"]', false],
    ["#save", false],
  ])("%s → %s", (selector, expected) => {
    expect(anchorsTextDerived({ selector })).toBe(expected);
  });

  it("reads the host chain too", () => {
    expect(
      anchorsTextDerived({
        selector: "button",
        hostChain: ['x-panel[title="A"]'],
      }),
    ).toBe(true);
  });
});

describe("buildReadinessInputs", () => {
  it("builds Baseline and Configured elements from captures and replays", () => {
    const inputs = buildReadinessInputs([stateOf([accountsFrame()])], {
      baselineId: "baseline",
      configuredId: "configured",
    });
    const [input, save] = inputs.baseline.elements;
    expect(input).toMatchObject({
      stateKey: "/accounts",
      frameKey: "top",
      replays: [{ runType: "fresh-document", verdict: "NOT_RESOLVED" }],
      verifiedStableIdOrName: false,
      hasVerifiedStableTestAttr: false,
      anchorsTextDerived: false,
      hitTest: null,
      selector: { resolved: false, ambiguous: false },
    });
    expect(save).toMatchObject({
      replays: [{ runType: "fresh-document", verdict: "DIRECT_STABLE" }],
      hasVerifiedStableTestAttr: true,
      verifiedStableIdOrName: true,
      hitTest: { points: 9, reached: 9 },
      selector: { resolved: true },
    });
    const [configuredInput, configuredSave] = inputs.configured!.elements;
    expect(configuredInput).toMatchObject({
      replays: [{ verdict: "DIRECT_STABLE" }],
      anchorsTextDerived: true,
    });
    // A config the frame skipped selects as the Baseline does.
    expect(configuredSave?.replays).toEqual(save?.replays);
    expect(inputs.baseline.states[0]).toMatchObject({
      runTypes: ["initial", "fresh-document"],
      readyMsSamples: [800],
    });
  });

  it("scores Configured above Baseline when the proposal fixes a per-load id", () => {
    const inputs = buildReadinessInputs([stateOf([accountsFrame()])], {
      baselineId: "baseline",
      configuredId: "configured",
    });
    const result = computeBaselineConfigured(
      inputs.baseline,
      inputs.configured,
    );
    expect(result.baseline.quickScan).toBe(false);
    expect(result.baseline.dimensions.D1.value).toBe(50);
    expect(result.configured?.dimensions.D1.value).toBe(100);
    expect(result.uplift).toBeGreaterThan(0);
  });

  it("is a Quick scan without a later independent run", () => {
    const frame = { ...accountsFrame(), replays: [] };
    const inputs = buildReadinessInputs([stateOf([frame], ["initial"])], {
      baselineId: "baseline",
    });
    expect(inputs.configured).toBeUndefined();
    expect(inputs.baseline.elements[1]).toMatchObject({
      hasVerifiedStableTestAttr: false,
      verifiedStableIdOrName: false,
    });
    const result = computeBaselineConfigured(inputs.baseline);
    expect(result.baseline.quickScan).toBe(true);
    expect(result.grade).toBe("Not assessed");
  });

  it("takes playback facts from the capture when the later run is a repeat", () => {
    const frame = accountsFrame();
    frame.replays = frame.replays.map((r) => ({ ...r, runType: "repeat" }));
    frame.capture = capture(
      frame.capture.elements,
      frame.capture.selections,
      "AMBIGUOUS",
    );
    const inputs = buildReadinessInputs(
      [stateOf([frame], ["initial", "repeat"])],
      {
        baselineId: "baseline",
      },
    );
    expect(inputs.baseline.elements[0]).toMatchObject({
      selector: { ambiguous: true, resolved: true },
      verifiedStableIdOrName: false,
    });
  });

  it("skips records without a captured selection", () => {
    const frame = accountsFrame();
    frame.capture = {
      ...frame.capture,
      elements: [...frame.capture.elements, facts("k-missing")],
    };
    const inputs = buildReadinessInputs([stateOf([frame])], {
      baselineId: "baseline",
    });
    expect(inputs.baseline.elements).toHaveLength(2);
  });
});

describe("readinessAppFacts", () => {
  it("collects frames, closed roots, canvases and partial frames", () => {
    const frame = accountsFrame();
    frame.crossOrigin = true;
    frame.capture = { ...frame.capture, closedShadowTargets: 3, partial: true };
    const app = readinessAppFacts([stateOf([frame])], {
      deploymentMode: "injected",
      csp: { status: "blocks", source: "meta" },
    });
    expect(app).toMatchObject({
      deploymentMode: "injected",
      multiLocale: false,
      closedShadowHosts: [
        { stateKey: "/accounts", frameKey: "top", targets: 3 },
      ],
      applicationFrames: [{ crossOrigin: true, hasAptyScript: false }],
      csp: { status: "blocks" },
      canvases: [
        { viewportShare: 0.5, pointerListeners: true, domControlsOver: false },
      ],
      budgetPartialFrames: 1,
      partial: false,
    });
    expect(readinessAppFacts([], {}).csp).toEqual({ status: "unverified" });
  });

  it("triggers G1, G2, G3 and G4 from the facts", () => {
    const frame = accountsFrame();
    frame.crossOrigin = true;
    frame.capture = { ...frame.capture, closedShadowTargets: 2 };
    const inputs = buildReadinessInputs([stateOf([frame])], {
      baselineId: "baseline",
      deploymentMode: "injected",
      csp: { status: "blocks", source: "network" },
    });
    const result = computeBaselineConfigured(inputs.baseline);
    const triggered = result.baseline.gates
      .filter((g) => g.triggered)
      .map((g) => g.id);
    expect(triggered).toEqual(expect.arrayContaining(["G1", "G2", "G3", "G4"]));
    expect(result.grade).toBe("Blocked");
  });
});
