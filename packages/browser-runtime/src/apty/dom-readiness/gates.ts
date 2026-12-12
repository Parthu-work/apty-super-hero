import {
  DEFAULT_READINESS_THRESHOLDS,
  type ReadinessThresholdValues,
} from "./thresholds.js";
import type {
  PersistenceResult,
  ReadinessAppFacts,
  ReadinessGateEvidence,
  ReadinessGateId,
  ReadinessGateResult,
  ScoredElement,
  StateInput,
} from "./types.js";

type Thresholds = Readonly<ReadinessThresholdValues>;

function gate(
  id: ReadinessGateId,
  triggered: boolean,
  evidence: ReadinessGateEvidence,
  affectedStates: Iterable<string>,
): ReadinessGateResult {
  return {
    id,
    triggered,
    status: triggered ? "triggered" : "clear",
    evidence,
    affectedStates: triggered ? [...new Set(affectedStates)].sort() : [],
  };
}

/** G1: a target inside a closed shadow root, seen in E or reported behind a closed host the collector could not enter. */
export function closedShadowGate(
  elements: ScoredElement[],
  app: ReadinessAppFacts,
): ReadinessGateResult {
  const states: string[] = [];
  let count = 0;
  for (const element of elements) {
    if (element.reach.shadow !== "closed") continue;
    count++;
    states.push(element.stateKey);
  }
  for (const host of app.closedShadowHosts ?? []) {
    if (host.targets <= 0) continue;
    count += host.targets;
    states.push(host.stateKey);
  }
  return gate("G1", count > 0, { count }, states);
}

/** G2: an application frame that is cross-origin in injected mode without Apty's script. */
export function unreachableFrameGate(
  elements: ScoredElement[],
  app: ReadinessAppFacts,
): ReadinessGateResult {
  if ((app.deploymentMode ?? "extension") !== "injected") {
    return gate("G2", false, { count: 0 }, []);
  }
  const frames = new Map<string, string>();
  for (const frame of app.applicationFrames ?? []) {
    if (frame.crossOrigin && !frame.hasAptyScript) {
      frames.set(`${frame.stateKey}\u0000${frame.frameKey}`, frame.stateKey);
    }
  }
  for (const element of elements) {
    if (element.reach.frameCrossOrigin && !element.reach.frameHasAptyScript) {
      frames.set(
        `${element.stateKey}\u0000${element.frameKey}`,
        element.stateKey,
      );
    }
  }
  return gate("G2", frames.size > 0, { count: frames.size }, frames.values());
}

/** G3: the main document's CSP does not allow the Apty script host; every state is affected. */
export function cspGate(
  states: StateInput[],
  app: ReadinessAppFacts,
): ReadinessGateResult {
  const csp = app.csp ?? { status: "unverified" };
  const evidence: ReadinessGateEvidence = {
    count: csp.status === "blocks" ? 1 : 0,
    ...(csp.source ? { source: csp.source } : {}),
  };
  if (csp.status === "unverified") {
    return {
      id: "G3",
      triggered: false,
      status: "unverified",
      evidence,
      affectedStates: [],
    };
  }
  return gate(
    "G3",
    csp.status === "blocks",
    evidence,
    states.map((s) => s.stateKey),
  );
}

/** G4: a pointer-listening canvas covers enough of the frame's viewport with no DOM controls over it. */
export function canvasGate(
  app: ReadinessAppFacts,
  t: Thresholds = DEFAULT_READINESS_THRESHOLDS,
): ReadinessGateResult {
  const blocking = (app.canvases ?? []).filter(
    (c) =>
      c.viewportShare >= t.gateCanvasViewportShare &&
      c.pointerListeners &&
      !c.domControlsOver,
  );
  return gate(
    "G4",
    blocking.length > 0,
    { count: blocking.length },
    blocking.map((c) => c.stateKey),
  );
}

/** G5: the share of measured D1 pairs (each pair counted once, unweighted) that played to another element. */
export function wrongTargetGate(
  persistence: PersistenceResult,
  t: Thresholds = DEFAULT_READINESS_THRESHOLDS,
): ReadinessGateResult {
  const total = persistence.measuredPairs;
  const count = persistence.wrongTargetPairs;
  if (total === 0) {
    return {
      id: "G5",
      triggered: false,
      status: "unverified",
      evidence: { count, total },
      affectedStates: [],
    };
  }
  const share = count / total;
  return gate(
    "G5",
    share > t.gateWrongTargetShare,
    { count, total, share },
    persistence.wrongTargetStates,
  );
}

export function evaluateGates(
  elements: ScoredElement[],
  states: StateInput[],
  app: ReadinessAppFacts,
  persistence: PersistenceResult,
  t: Thresholds = DEFAULT_READINESS_THRESHOLDS,
): ReadinessGateResult[] {
  return [
    closedShadowGate(elements, app),
    unreachableFrameGate(elements, app),
    cspGate(states, app),
    canvasGate(app, t),
    wrongTargetGate(persistence, t),
  ];
}

export function gatedStates(gates: ReadinessGateResult[]): string[] {
  return [
    ...new Set(
      gates.filter((g) => g.triggered).flatMap((g) => g.affectedStates),
    ),
  ].sort();
}
