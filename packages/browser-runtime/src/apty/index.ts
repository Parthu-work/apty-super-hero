export {
  redactHeaders,
  redactLog,
  redactLogs,
  redactSensitiveText,
  redactUrl,
} from "@apty/debug-contract";
export type {
  ApplicationAuditLimits,
  ApplicationAuditOutcome,
  ApplicationAuditProgress,
  ApplicationDiscoveryMode,
  RunApplicationAuditOptions,
} from "./application-audit.js";
export {
  DEFAULT_APPLICATION_MAX_PAGES,
  runApplicationDomHealthAudit,
} from "./application-audit.js";
export type {
  ApplicationAuditResult,
  ApplicationCoverage,
  CrossStateSelectorEvidence,
  PageAuditRecord,
  PageAuditStatus,
  PageDiscoverySource,
  PageNavigationModel,
} from "./application-scoring.js";
export { buildApplicationAuditResult } from "./application-scoring.js";
export {
  NotConfiguredClientDiagnosticsProvider,
  ScriptingClientDiagnosticsProvider,
} from "./client-diagnostics.js";
export {
  type AptyIntegrationConfig,
  getAptyIntegrationConfig,
  seedAptyIntegrationConfigDefaults,
  setAptyIntegrationConfig,
  updateAptyIntegrationConfig,
  watchAptyIntegrationConfig,
} from "./config.js";
export * from "./dom-config/index.js";
export * from "./dom-evidence/index.js";
export type { DomHealthAuditOutcome } from "./dom-health.js";
export { isUnsupportedPage, runDomHealthAudit } from "./dom-health.js";
export type {
  DomHealthAuditResult,
  DomHealthConfidence,
  DomHealthGrade,
  DomHealthMetricDetails,
  DomHealthMetricKey,
  DomHealthMetrics,
  DomHealthRecommendation,
  DomHealthRisk,
  EvidenceState,
  SelectorConfigurationEvidence,
} from "./dom-health-scoring.js";
export {
  buildDomHealthAuditResult,
  determineEvidenceState,
  isScoreMeaningful,
} from "./dom-health-scoring.js";
export {
  DOM_HEALTH_THRESHOLDS,
  type ResolvedThresholds,
  resolveThresholds,
  type ThresholdName,
  type ThresholdOverrides,
  thresholdReport,
} from "./dom-health-thresholds.js";
export * from "./dom-readiness/index.js";
export * from "./dom-verify/index.js";
export type {
  DesEvidence,
  ElementExplanation,
} from "./element-explanation.js";
export {
  type CorrelateOptions,
  type CorrelationCluster,
  correlateEvidence,
  formatTimeline,
} from "./evidence-correlation.js";
export {
  clearEvidence,
  evidenceRestored,
  getEvidence,
  getTrackedConversationCount,
  recordEvidence,
} from "./evidence-store.js";
export type {
  ConnectErrorCode,
  ConnectResult,
  DisconnectResult,
  ExtensionCaptureEntry,
  ExtensionConnectionStatus,
  ExtensionLogEntry,
  InspectResourceResult,
  InspectResourceStatus,
  ListResourcesResult,
  MatchedResource,
} from "./extension-network-inspector.js";
export {
  connectExtensionClient,
  disconnectExtensionClient,
  getActiveExtensionConnectionCount,
  getExtensionConnectionStatus,
  inspectResource,
  listObservedResources,
  listServiceWorkerLogs,
  MAX_INLINE_BODY_CHARS,
  matchResources,
} from "./extension-network-inspector.js";
export { sendExternalMessage } from "./external-messaging.js";
export type {
  CaptureStateResult,
  FrameCaptureResult,
} from "./frame-audit.js";
export {
  aggregateFrameSnapshots,
  captureApplicationState,
} from "./frame-audit.js";
export type {
  AuditFrame,
  FrameAccessibilitySummary,
} from "./frame-tree.js";
export { getFrameTree } from "./frame-tree.js";
export type {
  DuplicateCallWarning,
  OrchestratorAction,
  OrchestratorBudgetStatus,
  ToolCallRecord,
} from "./investigation-orchestrator.js";
export {
  clearToolCallLog,
  decideNextAction,
  getBudgetStatus,
  getToolCallLog,
  getTrackedCallLogCount,
  ORCHESTRATOR_LIMITS,
  recordToolCall,
} from "./investigation-orchestrator.js";
export type { InvestigationPlan, PlanStep } from "./investigation-planner.js";
export { planInvestigation } from "./investigation-planner.js";
export type {
  AptyComponentKind,
  Hypothesis,
  HypothesisStatus,
  InvestigationSession,
  InvestigationStatus,
  StartInvestigationInput,
  UpdateHypothesisInput,
  UpdateInvestigationInput,
  VerificationAttempt,
} from "./investigation-session.js";
export {
  clearInvestigation,
  getInvestigation,
  getTrackedInvestigationCount,
  investigationsRestored,
  recordVerificationAttempt,
  startInvestigation,
  stopInvestigation,
  updateInvestigation,
} from "./investigation-session.js";
export type {
  ClassifiableLogEntry,
  LogCategory,
  LogClassificationHint,
} from "./log-classification.js";
export {
  classifyLogEntry,
  summarizeLogCategories,
} from "./log-classification.js";
export type {
  CapturedNetworkRequest,
  NetworkCaptureSession,
  NetworkCaptureStatus,
  StartCaptureResult,
  StopCaptureResult,
} from "./network-capture-session.js";
export {
  getActiveCaptureCount,
  getNetworkCaptureStatus,
  startNetworkCapture,
  stopNetworkCapture,
} from "./network-capture-session.js";
export type { NavigationModel } from "./page-navigation.js";
export {
  collectPageLinks,
  getNavigationModel,
  navigateTab,
  waitForDomStable,
  waitForTabLoad,
} from "./page-navigation.js";
export {
  type AptyPeer,
  allowListFix,
  isValidExtensionId,
  PEER_NAMES,
  peerExtensionId,
  peerExtensionIdPatch,
  peerFailureMessage,
} from "./peers.js";
export {
  buildRouteKey,
  type FrameSignatureEntry,
  type RouteKey,
  type RouteKeyConfidence,
  type RouteKeySummary,
  type RouteSignal,
} from "./route-key.js";
export {
  analyzeRouteProbe,
  captureRouteProbeStep,
  type ProbeText,
  type RouteProbeAnalysis,
  type RouteProbeFrameOwner,
  type RouteProbeFrameRecord,
  type RouteProbeReport,
  type RouteProbeSession,
  type RouteProbeSignal,
  type RouteProbeStep,
  startRouteProbe,
  type TraversalModeHint,
  toShareableRouteProbeReport,
} from "./route-probe.js";
export {
  ConfiguredServiceWorkerDiagnosticsProvider,
  NotConfiguredServiceWorkerDiagnosticsProvider,
  type ServiceWorkerDiagnosticsConfig,
} from "./service-worker-diagnostics.js";
export type {
  AuditStateFingerprint,
  StateComparison,
} from "./state-fingerprint.js";
export {
  compareStateFingerprints,
  computeStateFingerprint,
} from "./state-fingerprint.js";
export {
  ExternalMessageStudioDiagnosticsProvider,
  NotConfiguredStudioDiagnosticsProvider,
} from "./studio-diagnostics.js";
export type {
  AptyClientDiagnosticsProvider,
  AptyClientStatus,
  AptyIntegrationStatus,
  AptyLog,
  AptyObservedResource,
  AptyResourceBody,
  AptyServiceWorkerDiagnosticsProvider,
  AptyServiceWorkerStatus,
  AptyStudioDiagnosticsProvider,
  AptyStudioStatus,
  AptyWidgetDiagnosticsProvider,
  AptyWidgetStatus,
  DiagnosisConfidence,
  DiagnosticEvidence,
  EvidenceSource,
  NewDiagnosticEvidence,
} from "./types.js";
export {
  buildValidationBundle,
  chromeVersionFrom,
  VALIDATION_BUNDLE_SCHEMA,
  type ValidationBundle,
  type ValidationBundleInput,
} from "./validation-bundle.js";
export {
  NotConfiguredWidgetDiagnosticsProvider,
  ScriptingWidgetDiagnosticsProvider,
} from "./widget-diagnostics.js";
