import type {
  ReachFacts,
  ScoredElement,
  SelectorShape,
  StateInput,
} from "../types.js";

export function shape(overrides: Partial<SelectorShape> = {}): SelectorShape {
  return {
    levels: 1,
    leafConditions: 1,
    identityAttributeCount: 1,
    allLevelsAttributeAnchored: true,
    partial: null,
    hasHas: false,
    hasNth: false,
    tagOnly: false,
    ambiguous: false,
    resolved: true,
    inaccessible: false,
    ...overrides,
  };
}

export function reach(overrides: Partial<ReachFacts> = {}): ReachFacts {
  return {
    frameCrossOrigin: false,
    frameHasAptyScript: false,
    shadow: "none",
    canvasDrawn: false,
    inertClickable: false,
    ...overrides,
  };
}

export function element(overrides: Partial<ScoredElement> = {}): ScoredElement {
  return {
    key: "el",
    stateKey: "s1",
    frameKey: "top",
    importance: "control",
    groupOrdinal: 0,
    selector: { q: 1 },
    reach: reach(),
    visible: true,
    hitTest: { points: 9, reached: 9 },
    qualityName: true,
    hasVerifiedStableTestAttr: true,
    verifiedStableIdOrName: false,
    anchorsTextDerived: false,
    replays: [{ runType: "fresh-document", verdict: "DIRECT_STABLE" }],
    ...overrides,
  };
}

export function state(overrides: Partial<StateInput> = {}): StateInput {
  const stateKey = overrides.stateKey ?? "s1";
  return {
    stateKey,
    urlTemplate: `/${stateKey}`,
    routeConfidence: "high",
    mergedWithAnother: false,
    readyMsSamples: [500],
    busyNonIgnorableCount: 0,
    runTypes: ["initial", "fresh-document"],
    ...overrides,
  };
}
