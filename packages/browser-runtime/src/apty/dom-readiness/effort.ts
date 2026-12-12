import { gatedStates } from "./gates.js";
import { anchorQuality, elementMinCredit } from "./metrics.js";
import {
  DEFAULT_READINESS_THRESHOLDS,
  type ReadinessThresholdValues,
} from "./thresholds.js";
import type {
  EffortEstimate,
  ReadinessGateResult,
  ScoredElement,
  StateInput,
} from "./types.js";

type Thresholds = Readonly<ReadinessThresholdValues>;

/** Residual: q below the floor, or any measured D1 pair credited below the floor. */
export function isResidualElement(
  element: ScoredElement,
  t: Thresholds = DEFAULT_READINESS_THRESHOLDS,
): boolean {
  if (anchorQuality(element.selector, t) < t.residualMaxAnchorQuality) {
    return true;
  }
  const credit = elementMinCredit(element, t);
  return credit !== null && credit < t.residualMinCredit;
}

/** 4.11, over the analysed set E of the configuration being scored. */
export function estimateEffort(
  elements: ScoredElement[],
  states: StateInput[],
  gates: ReadinessGateResult[],
  t: Thresholds = DEFAULT_READINESS_THRESHOLDS,
): EffortEstimate {
  const residualByState = new Map<string, string[]>();
  for (const state of states) residualByState.set(state.stateKey, []);
  let residual = 0;
  for (const element of elements) {
    if (!residualByState.has(element.stateKey)) {
      residualByState.set(element.stateKey, []);
    }
    if (!isResidualElement(element, t)) continue;
    residual++;
    residualByState.get(element.stateKey)?.push(element.key);
  }
  const gated = gatedStates(gates);
  for (const stateKey of gated) {
    if (!residualByState.has(stateKey)) residualByState.set(stateKey, []);
  }
  const minutes =
    residual * t.effortMinutesPerElement +
    gated.length * t.effortMinutesPerGate;
  return {
    hours: Math.round((minutes / 60) * 10) / 10,
    residualElements: residual,
    gatedStates: gated.length,
    minutesPerElement: t.effortMinutesPerElement,
    minutesPerGate: t.effortMinutesPerGate,
    perState: [...residualByState].map(([stateKey, residualElements]) => ({
      stateKey,
      residualElements,
      gated: gated.includes(stateKey),
    })),
  };
}
