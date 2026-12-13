import {
  applyConfidenceCaps,
  type ConfidenceCap,
  DEFAULT_FRAME_ACCESSIBILITY,
  type DomHealthConfidence,
  determineEvidenceState,
  type EvidenceState,
  isScoreMeaningful,
} from "../dom-health-scoring.js";
import type { FrameAccessibilitySummary } from "../frame-tree.js";
import {
  DEFAULT_READINESS_THRESHOLDS,
  type ReadinessThresholdValues,
} from "./thresholds.js";
import type {
  ReadinessAppFacts,
  ReadinessConfidence,
  StateInput,
} from "./types.js";

type Thresholds = Readonly<ReadinessThresholdValues>;

/** The kept evidence states, with a missing D1 turning a scorable run into a Quick scan (`PARTIAL_EVIDENCE`). */
export function readinessEvidenceState(
  analysedElements: number,
  frames: FrameAccessibilitySummary,
  persistenceMeasured: boolean,
): EvidenceState {
  const state = determineEvidenceState(analysedElements, frames);
  if (isScoreMeaningful(state) && !persistenceMeasured) {
    return "PARTIAL_EVIDENCE";
  }
  return state;
}

export type HighConfidenceCriterion =
  | "min-states"
  | "fresh-document-on-all-states"
  | "sibling-or-session-share"
  | "min-elements"
  | "all-frames-read"
  | "coverage-checklist"
  | "run-complete";

function uncappedConfidence(
  states: StateInput[],
  analysedElements: number,
  app: ReadinessAppFacts,
  t: Thresholds,
): { level: DomHealthConfidence; unmet: HighConfidenceCriterion[] } {
  const total = states.length;
  const withRun = (...types: StateInput["runTypes"]) =>
    states.filter((s) => types.some((type) => s.runTypes.includes(type)))
      .length;
  const fresh = withRun("fresh-document");
  const siblingOrSession = withRun("sibling-record", "new-session");
  const frames = app.frames ?? DEFAULT_FRAME_ACCESSIBILITY;
  const checklist = app.coverageChecklistAnswered ?? null;

  const unmet: HighConfidenceCriterion[] = [];
  if (total < t.confidenceHighMinStates) unmet.push("min-states");
  if (total === 0 || fresh < total) unmet.push("fresh-document-on-all-states");
  if (
    total === 0 ||
    siblingOrSession / total < t.confidenceHighSiblingOrSessionShare
  ) {
    unmet.push("sibling-or-session-share");
  }
  if (analysedElements < t.confidenceHighMinElements) {
    unmet.push("min-elements");
  }
  if (frames.framesFailed > 0 || frames.framesInaccessible > 0) {
    unmet.push("all-frames-read");
  }
  if (checklist === null || checklist < t.confidenceHighChecklistShare) {
    unmet.push("coverage-checklist");
  }
  if (app.partial) unmet.push("run-complete");

  if (unmet.length === 0) return { level: "HIGH", unmet };
  const medium =
    fresh >= 1 && analysedElements >= t.confidenceMediumMinElements;
  return { level: medium ? "MEDIUM" : "LOW", unmet };
}

/** 4.10: HIGH / MEDIUM / LOW, then the caps. */
export function assessReadinessConfidence(
  states: StateInput[],
  analysedElements: number,
  app: ReadinessAppFacts = {},
  t: Thresholds = DEFAULT_READINESS_THRESHOLDS,
): ReadinessConfidence {
  const { level, unmet } = uncappedConfidence(states, analysedElements, app, t);
  const caps: ConfidenceCap[] = [...(app.confidenceCaps ?? [])];
  if ((app.budgetPartialFrames ?? 0) > 0) {
    caps.push({ cap: "MEDIUM", reason: "a frame stopped at its budget" });
  }
  if (app.nonStandardViewport) {
    caps.push({ cap: "MEDIUM", reason: "non-standard viewport" });
  }
  return {
    level: applyConfidenceCaps(level, caps),
    uncapped: level,
    unmet,
    caps,
  };
}
