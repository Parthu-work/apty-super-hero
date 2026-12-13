export {
  type DriftBaseline,
  type DriftBreak,
  type DriftElement,
  type DriftFrame,
  type DriftResult,
  type DriftState,
  type DriftStateResult,
  driftBaseline,
  isCheckableSelector,
  keepableUrl,
  runDriftCheck,
  selectorValues,
} from "./drift.js";
export {
  DEFAULT_VERIFY_LIMITS,
  VERIFY_LIMIT_DEFINITIONS,
  type VerifyLimitId,
  type VerifyLimits,
} from "./limits.js";
export {
  PILOT_EVIDENCE_SCHEMA,
  type PilotEvidence,
  pilotEvidence,
} from "./pilot-evidence.js";
export {
  BASELINE_CONFIG_ID,
  COMBINED_CONFIG_ID,
  candidateConfigId,
  candidateOverrides,
  combinedConfig,
  PARTIAL_ROWS_FUNCTION,
  planVerification,
} from "./plan.js";
export {
  verificationCandidates,
  withVerification,
  withVerificationSkipped,
} from "./report.js";
export {
  outcomeChange,
  type SelectRulesInput,
  selectRules,
} from "./select-rules.js";
export {
  type ConfiguredFrameSelections,
  runVerifySweep,
  type StateSweepResult,
  type SweepDeps,
  type SweepFrame,
  type SweepOptions,
  type SweepProgress,
  type SweepResult,
  type SweepState,
  shapeOfSelection,
  VERIFY_CAPTURE_REQUEST,
  VERIFY_REPLAY_REQUEST,
  type VerifyCaptureResponse,
  type VerifyReplayResponse,
  verdictRows,
} from "./sweep.js";
export { chromeSweepDeps } from "./sweep-chrome.js";
export type * from "./types.js";
