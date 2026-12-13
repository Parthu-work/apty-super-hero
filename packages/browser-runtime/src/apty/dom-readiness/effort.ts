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
  return {
    hours: effortHours(
      residual,
      gated.length,
      t.effortMinutesPerElement,
      t.effortMinutesPerGate,
    ),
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

/** `(residual × minutesPerElement + gatedStates × minutesPerGate) / 60`, to one decimal. */
export function effortHours(
  residualElements: number,
  gatedStates: number,
  minutesPerElement: number,
  minutesPerGate: number,
): number {
  const minutes =
    residualElements * minutesPerElement + gatedStates * minutesPerGate;
  return Math.round((minutes / 60) * 10) / 10;
}

/** The same estimate with the SE's own minutes (the report's editable inputs); negative or non-finite minutes keep the estimate's. */
export function recomputeEffort(
  effort: EffortEstimate,
  minutes: { perElement?: number; perGate?: number },
): EffortEstimate {
  const valid = (value: number | undefined, fallback: number) =>
    value !== undefined && Number.isFinite(value) && value >= 0
      ? value
      : fallback;
  const minutesPerElement = valid(minutes.perElement, effort.minutesPerElement);
  const minutesPerGate = valid(minutes.perGate, effort.minutesPerGate);
  return {
    ...effort,
    minutesPerElement,
    minutesPerGate,
    hours: effortHours(
      effort.residualElements,
      effort.gatedStates,
      minutesPerElement,
      minutesPerGate,
    ),
  };
}
