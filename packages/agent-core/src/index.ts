// AI SDK
export { aisdk } from "@openai/agents-extensions/ai-sdk";
// Agent
export { AptyAgent } from "./agent/index.js";
export * from "./answer/index.js";
export {
  CASE_CONTENT_NOT_KEPT,
  CASE_CONTENT_TOOLS,
  withoutCaseContent,
} from "./apty/case-content.js";
export {
  APTY_CONTENT_DOMAIN,
  type ContentHostVerdict,
  checkContentHost,
} from "./apty/content-host.js";
export {
  type AptyContentContext,
  type AptyContentSource,
  type AptyContextFailure,
  type AptyContextInput,
  type AptyContextResult,
  type AptyFetchFailure,
  type AptyFileExtra,
  type AptyFileResult,
  type AptyFileScope,
  type AptyFileSpec,
  type AptyVersion,
  httpFailure,
} from "./apty/content-source.js";
export {
  INFERRED_CONDITIONS,
  isInferredFinding,
  PARTLY_INFERRED_CONDITIONS,
} from "./apty/coverage/inferred.js";
export type {
  Intake,
  IntakeField,
  IntakeFieldState,
  IntakeFrom,
  IntakeIds,
  IntakeIssue,
} from "./apty/coverage/intake.js";
export {
  DEMOTION,
  demotedRules,
  RULE_REGISTRY,
  type RulePrecision,
  type RuleRegistry,
  type RuleStatus,
  ruleStatus,
} from "./apty/coverage/registry.js";
export {
  CASE_SYMPTOMS,
  type CheckGroup,
  ENABLED_SYMPTOMS,
  GROUP_ORDER,
  groupsFor,
  groupsForVersion,
  type SymptomId,
  USER_GROUPS,
} from "./apty/coverage/symptoms.js";
export {
  CONTAINER_THRESHOLD_5X,
  constantScreenToken,
  containersScorePasses,
} from "./apty/elements/container-score.js";
export { type AptyIdKind, idShapeIssue } from "./apty/ids.js";
export {
  LOCAL_ONLY_KEYS,
  type LocalOnlyValue,
  localOnlyValues,
  localOnlyValuesOfText,
  withLocalOnly,
} from "./apty/local-only.js";
export { hasRedactionPlaceholder } from "./apty/redaction-placeholder.js";
export type { RegexOutcome, RegexOutcomes } from "./apty/regex.js";
export {
  releaseAtLeast,
  STEP_WAIT_TIME_FROM,
  WIDGET_DISPLAY_PER_ENVIRONMENT_FROM,
} from "./apty/releases.js";
export * as rules from "./apty/rules/index.js";
export {
  type Fault as MirrorFault,
  type ItemDrop,
  type MirrorOutcome,
  mirrorFile,
} from "./apty/schema-mirror/index.js";
export { constantScriptResult } from "./apty/scripts/constant.js";
export {
  type InventoryFile,
  inventory,
  type ScriptEntry,
  type ScriptKind,
} from "./apty/scripts/inventory.js";
export {
  type ParseResult,
  parseScript,
  type ScriptWrapper,
  WRAPPERS,
  type WrapperId,
} from "./apty/scripts/parse.js";
export {
  type ScriptFacts,
  type SelectorRef,
  type StorageRead,
  staticFacts,
} from "./apty/scripts/static-refs.js";
export {
  type ScriptRuleId,
  type ScriptVerdict,
  scriptVerdicts,
} from "./apty/scripts/verdicts.js";
export {
  type AptyIds,
  type AptyVersionAdapter,
  adapterFor,
  type ContentConfigs,
  type EnvironmentMatch,
  environmentOrder4x,
  fileTimestamp4x,
  fileTimestamp5x,
  mergedContentConfig4x,
  regexPatterns4x,
  type TimestampInput,
  versionFromIds,
  wildcardMatches,
  wildcardMatchesWhole,
} from "./apty/versions/index.js";
export * from "./ask-dapty/index.js";
export {
  CASE_CONTINUE_HOURS,
  CASE_DOM_CONFIG_FILE_MAX,
  CASE_NOTE_MAX,
  CASE_OUTCOMES,
  CASE_RETENTION_DAYS,
  CASE_SYMPTOM_MAX,
  type CaseCheck,
  type CaseDomConfig,
  type CaseFinding,
  type CaseIssueMark,
  type CaseKbShown,
  type CaseOutcome,
  type CaseRecord,
  type CaseTurn,
  caseExpired,
  caseToContinue,
  closeCase,
  hostAlias,
  markFinding,
  markIssue,
  newCase,
  newCaseId,
  otherSite,
  type PilotMeasures,
  pilotMeasures,
  pilotMeasuresCsv,
  rulePrecision,
  rulePrecisionCsv,
  type SymptomResolution,
  siteKeyOf,
  symptomResolution,
  symptomResolutionCsv,
  turnStartsCase,
  withTurn,
} from "./case/case.js";
export {
  type AggregateInput,
  aggregate,
  CASE_HEADLINES,
  type CaseCause,
  type CaseRunResult,
  type CaseStatus,
  changedRows,
} from "./case-run/aggregate.js";
export {
  type AreaStatus,
  type ChecklistRow,
  type RowArea,
  type RowSource,
  type RowStatus,
  rowAreas,
  rowSummary,
  withRow,
} from "./case-run/rows.js";
export {
  type AiDestination,
  type DestinationVerdict,
  destinationAllowed,
  destinationOf,
  type KbEgressDecision,
  type KbEgressReason,
  kbEgressAllowed,
  requestUrlAllowed,
} from "./config/destination.js";
export {
  type EffectiveSettings,
  effectiveSettings,
  isDemoKbPack,
  isUserCustomModel,
  type RedactionFloor,
  type RedactionFloorReason,
  settingsForWrite,
  strongerRedaction,
} from "./config/effective-settings.js";
// Config
export {
  AI_PROVIDERS,
  type AIProviderConfig,
  type AIProviderKey,
  type AppSettings,
  type AutomationMode,
  type CustomModelConfig,
  createConversationConfig,
  DEFAULT_ANTHROPIC_SUMMARY_MODEL,
  DEFAULT_APP_SETTINGS,
  DEFAULT_CHAT_MODEL,
  DEFAULT_CONVERSATION_CONFIG,
  DEFAULT_PROVIDER_REQUEST_CAP,
  detectProviderFromHost,
  isValidConversationStorage,
  MAX_OUTPUT_TOKENS_RANGE,
  type MigratedSettings,
  migrateSettings,
  normalizeConversationConfig,
  PHI_APPROVED_PROVIDERS,
  PROVIDER_REQUEST_CAPS,
  type ProviderType,
  providerRequestCap,
  REDACTION_MODES,
  REQUEST_TOKEN_BUDGET_RANGE,
  type RedactionModeSetting,
  SCREENSHOT_POLICIES,
  type ScreenshotPolicySetting,
  SETTINGS_MIGRATIONS,
  SETTINGS_VERSION,
  type SettingsMigration,
  STORAGE_KEYS,
  type StorageKey,
  SUPERSEDED_PRESET_HOSTS,
  summaryModelFor,
  type ToolCallingSupport,
  validateAutomationMode,
  withSettingsDefaults,
} from "./config/index.js";
export {
  ASK_DAPTY_APPLICATION_TYPES,
  type AskDaptyApplicationType,
  type AskDaptyOff,
  type AskDaptyPolicy,
  type AskDaptySource,
  type AskDaptyWhen,
  AUDIT_RETENTION_RANGE,
  askDaptyPolicy,
  askDaptySource,
  askDaptyWhen,
  auditRetentionDays,
  BUILT_IN_ASK_DAPTY,
  caseRetentionDays,
  customModelsAllowed,
  domConfigRetentionDays,
  hasAllowList,
  isLoopbackHost,
  KB_PACK_CHECK_HOURS,
  KB_PACK_SOURCE_VERSIONS,
  type KbPackSourceVersion,
  type KbToModel,
  kbPackCheckHours,
  kbPackManaged,
  kbPackSources,
  kbToMcpAllowed,
  MAX_PACK_AGE_RANGE,
  mcpBridgeAllowed,
  ORG_POLICY_DEFAULTS,
  type OrgPolicy,
  type OrgPolicyParseOptions,
  type OrgPolicyPreset,
  type OrgPolicyState,
  orgPolicyStateOf,
  originOf,
  parseOrgPolicy,
  policyOf,
  RESTRICTIVE_ORG_POLICY,
} from "./config/org-policy.js";
// Context
export { ContextManager } from "./context/manager.js";
export type {
  Context,
  ContextManagerOptions,
  ContextProvider,
  ContextProviderCapabilities,
  ContextQuery,
  ContextType,
} from "./context/types.js";
export {
  formatContextsForPrompt,
  isContext,
  resolveContexts,
} from "./context/utils.js";
// Conversation
export { ConversationCompressor } from "./conversation/compressor.js";
export { ConversationManager } from "./conversation/manager.js";
export { Session } from "./conversation/session.js";
export { SessionStorage } from "./conversation/storage.js";
export { isSummaryItem } from "./conversation/summary-item.js";
export {
  type DecisionPack,
  KB_EXPLAIN_INSTRUCTION,
  KB_NO_CARD_INSTRUCTION,
  type KbDecision,
  type KbDeliveryFailure,
  type KbFollowUp,
  kbUnknownSettingInstruction,
  packIdOf,
  type TabVersion,
  type TabVersionSource,
  type TurnDecision,
  type TurnRoute,
} from "./kb/decision.js";
export {
  KB_SOURCE,
  type KbCardRef,
  type KbSourceTag,
  kbCardIds,
  kbCardsIn,
  kbSourceTag,
  kbTagOf,
  kbWithheldForMcp,
  kbWithheldText,
  withholdKbText,
} from "./kb/egress.js";
export {
  type NamedFileKind,
  type NamedFileVersion,
  namedFileVersion,
} from "./kb/file-version.js";
export { createKbIndexSet } from "./kb/index-set.js";
export {
  type KbCardTitle,
  proposeSynonyms,
  type SynonymProposal,
  type SynonymSource,
  searchCardTitles,
} from "./kb/learning.js";
// KB packs and search
export {
  canonicalJson,
  describeKbPack,
  KB_APTY_VERSIONS,
  KB_CLASSIFIER_REVISION,
  KB_LAYERS,
  KB_PACK_KIND,
  KB_PACK_LIMITS,
  KB_PACK_SCHEMA_VERSION,
  KB_PACK_STALE_DAYS,
  type KbAptyVersion,
  type KbCard,
  type KbChunk,
  type KbImportResult,
  type KbLayer,
  type KbPack,
  type KbPackErrorCode,
  type KbPackInfo,
  type KbPackParseResult,
  type KbPackState,
  type KbReplaceStop,
  kbCardLocation,
  kbCardUrl,
  kbPackAgeDays,
  kbPackNeedsRebuild,
  parseKbPack,
  type Sha256Hex,
} from "./kb/pack.js";
export {
  base64ToBytes,
  isInvalidSite,
  KB_PACK_EXPIRING_DAYS,
  KB_SIGNATURE_ALG,
  KB_SIGNATURE_CONTEXT,
  type KbPackSignature,
  type KbPackUnusableReason,
  type KbPackUsability,
  type KbPackValidity,
  type KbPackValidityState,
  type KbSignatureCrypto,
  type KbSignedFields,
  type KbTrustResult,
  kbKeyIdOf,
  kbPackUsability,
  kbPackValidity,
  kbSignedMessage,
  type TrustedPackKey,
  verifyKbPackSignature,
} from "./kb/pack-signature.js";
export {
  isKbSyncSuccess,
  type KbPackSync,
  type KbSyncOutcome,
  type KbSyncReason,
  type KbSyncRecord,
  type KbSyncResult,
  type KbSyncSendRow,
  kbSyncBackoffMs,
} from "./kb/pack-sync.js";
export {
  createKbIndex,
  hasLayerHint,
  KB_COVERAGE_DEFAULTS,
  type KbCoverageSettings,
  type KbIndex,
  type KbIndexInfo,
  type KbNotCoveredReason,
  type KbRoutingChoices,
  type KbSearchHit,
  type KbSearchOptions,
  type KbSearchResult,
  layerHint,
} from "./kb/search.js";
export {
  type KbSelfCheckReport,
  type KbSelfCheckSummary,
  kbSelfCheck,
  kbSelfCheckSummary,
} from "./kb/self-check.js";
export { stem } from "./kb/stem.js";
export { KB_SYNONYM_GROUPS } from "./kb/synonyms.js";
export {
  analyze as kbTerms,
  CONTEXT_WORDS,
  containsPhrase as kbContainsPhrase,
  NOT_A_SETTING,
  namedPhrases,
} from "./kb/text.js";
export {
  BUILT_IN_PACK_KEYS,
  DEMO_PACK_KEY,
  KB_OWNER_PACK_KEYS,
  type KbTrustPolicy,
  kbTrustPolicyOf,
} from "./kb/trusted-keys.js";
// Generic Storage
export type {
  BaseKeyValueStorage,
  KeyValueStorage,
  WatchCallback,
} from "./storage/index.js";
export { InMemoryStorage } from "./storage/memory.js";
// Tools
export { calculatorTool } from "./tools/calculator.js";
export { httpFetchTool } from "./tools/http-fetch.js";
export { tool } from "./tools/index.js";
export {
  capStrictTools,
  hasNoProperties,
  PROVIDER_SCHEMA_RULES,
  type ProviderSchemaRules,
  type RewrittenToolSchema,
  rewriteToolSchema,
  type SchemaProvider,
  schemaViolations,
} from "./tools/provider-schema.js";
export {
  type ToolExecutionContext,
  type ToolMetadata,
  ToolRegistry,
  type UnifiedToolDefinition,
} from "./tools/registry.js";
// Types
export type {
  AfterResponsePayload,
  AgentEvent,
  AgentInputItem,
  AgentMetrics,
  AgentPlugin,
  AgentPluginContext,
  AgentPluginHooks,
  AiSdkModel,
  AptyAgentOptions,
  BeforeChatPayload,
  ChatOptions,
  CompressionConfig,
  CompressionOptions,
  ConversationConfig,
  ForkInfo,
  FunctionTool,
  ImageInput,
  LocalAnswer,
  LocalAnswerFinal,
  LocalDecision,
  LocalResponder,
  MetricsPayload,
  OpenAIAgent,
  OutboundFilter,
  OutboundRequestContext,
  RequestReport,
  RunCheckRequest,
  SerializedSession,
  SessionConfig,
  SessionStorageAdapter,
  SessionSummary,
  SessionTree,
  SettledLocalAnswer,
  StreamingLocalAnswer,
  ToolEventPayload,
} from "./types.js";
export { isLocalAnswer, settledAnswer } from "./types.js";
export {
  CancellationError,
  CancellationToken,
} from "./utils/cancellation-token.js";
export type { ClassifiedLlmError } from "./utils/errors.js";
// Utils
export {
  AgentError,
  classifyLlmError,
  ErrorCode,
  LLMError,
  LLMStreamError,
  ToolError,
  ToolTimeoutError,
  TurnCancelledError,
} from "./utils/errors.js";
export { generateId } from "./utils/id-generator.js";
export { safeJsonParse } from "./utils/json.js";
export {
  createLogger,
  getLogLevel,
  type Logger,
  type LogLevel,
  setLogLevel,
} from "./utils/logger.js";
export {
  DEFAULT_RETENTION_MS,
  isExpired,
  type RetentionPolicy,
  selectForEviction,
} from "./utils/retention.js";
export { isTransientScreenshotItem } from "./utils/screenshot-shaping.js";
