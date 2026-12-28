// AI SDK
export { aisdk } from "@openai/agents-extensions/ai-sdk";
// Agent
export { AptyAgent } from "./agent/index.js";
export {
  KB_EXPLAIN_INSTRUCTION,
  KB_NO_CARD_INSTRUCTION,
  type TabVersion,
  type TabVersionSource,
  type TurnDecision,
  type TurnRoute,
} from "./agent/turn-decision.js";
export * from "./answer/index.js";
export {
  CASE_CONTENT_NOT_KEPT,
  CASE_CONTENT_TOOLS,
  withoutCaseContent,
} from "./apty/case-content.js";
export {
  APTY_CONTENT_DOMAIN,
  type ContentHostVerdict,
  type ContentUrlParts,
  checkContentHost,
  contentBaseOf,
  contentUrlPartsIn,
  versionOfContentHost,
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
  IntakePageReason,
  IntakeProblemCode,
  ItemKind,
} from "./apty/coverage/intake.js";
export {
  collectFor,
  pausedCaseRun,
  pausedReason,
  pausedRow,
} from "./apty/coverage/paused-rules.js";
export {
  DEMOTION,
  demotedRules,
  RULE_REGISTRY,
  type RulePrecision,
  type RuleRegistry,
  type RuleStatus,
  ruleStatus,
} from "./apty/coverage/registry.js";
export { RULE_LABELS } from "./apty/coverage/rule-labels.js";
export {
  type CheckedTopic,
  checkedTopics,
  HANDOFF_IDS,
  type HandoffId,
} from "./apty/coverage/scope.js";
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
  keptVerdictCounts,
  NO_RULE,
  parseVerdictCounts,
  type VerdictCount,
  type VerdictFacts,
  type VerdictKey,
  type VerdictVote,
  verdictKey,
  verdictReport,
  withVote,
  wrongVerdictReport,
} from "./apty/coverage/verdict-counts.js";
export {
  symptomsForVersion,
  VERSION_NAMED,
  type VersionFeature,
  type VersionNote,
  versionNoteText,
} from "./apty/coverage/version-names.js";
export {
  CONTAINER_THRESHOLD_5X,
  constantScreenToken,
  containersScorePasses,
} from "./apty/elements/container-score.js";
export {
  type NamedFileKind,
  type NamedFileVersion,
  namedFileVersion,
} from "./apty/file-version.js";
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
  BUTTONS_PRIMARY_FROM,
  type Change5x,
  CODE_PINS,
  changedIn5x,
  DEFECTS_READ_FROM,
  DISABLED_LANGUAGES_LEFT_OUT_FROM,
  DONE_TRANSLATED_FROM,
  FIELD_MESSAGE_ON_FIELD_FROM,
  FLIPPED_BALLOON_STAYS_FROM,
  HIGHLIGHT_LEAVES_FROM,
  inactiveSegmentsLeaveFile,
  NEW_PANEL_FROM,
  NUMBERS_COMPARED_FROM,
  RULE_FAILS_ALONE_FROM,
  RULES_ISOLATED_FROM,
  releaseAtLeast,
  SAVED_WEEKDAYS_FROM,
  SPLIT_WAIT_FROM,
  STEP_WAIT_TIME_FROM,
  savedWeekdayOffset,
  splitAttempts,
  UNSET_WINDOW_FROM,
  USER_FILE_RETRIED_FROM,
  VERIFIED_ON,
  VIDEO_LINKS_READ_FROM,
  WIDGET_DISPLAY_PER_ENVIRONMENT_FROM,
} from "./apty/releases.js";
export {
  ANNOUNCE_NO_SEGMENT_HIDDEN_FROM,
  ANY_HOST_FROM,
  ANY_HOST_OPTIONAL_FROM,
  AT_RISK_DROPPED_FROM,
  BAD_STORAGE_VALUE_SKIPPED_FROM,
  type Change4x,
  changedIn4x,
  clientRelease4x,
  DISABLE_SETS_OFFSCREEN_FROM,
  FRAME_SCROLL_NOT_ADDED_FROM,
  FRAMES_FILLED_AT_START_FROM,
  HIDDEN_FRAMES_FROM,
  IGNORE_DOM_FROM,
  IGNORE_PER_CHANGE_FROM,
  mayHaveWidgetSso,
  NEW_TAB_FIX_FROM,
  NONCE_FROM,
  PROD_LOGS_FROM,
  RELAUNCH_KEEPS_STEP_FROM,
  SHADOW_CHANGES_READ_FROM,
  SPA_RERUN_FROM,
  STEP_EVENTS_KEEP_STEP_FROM,
  SVAL_FROM,
  THEME_CSS_ON_VALIDATION_ICON_FROM,
  WINDOW_VARIABLES_FROM,
} from "./apty/releases-4x.js";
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
  type StepWorld4x,
  TOOL_SCRIPT_FILES,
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
  apiReads4x,
  NO_API_5X_FIX,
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
  type SnippetMatch,
  snippetMatch5x,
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
export { groupsFine, hidesTheRest, leftToDo } from "./case-run/left-to-do.js";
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
export { type Fixer, whoFixes } from "./case-run/who-fixes.js";
export { STORE_BUILD } from "./config/build-flags.js";
export {
  type AiDestination,
  type DestinationVerdict,
  destinationAllowed,
  destinationOf,
  requestUrlAllowed,
} from "./config/destination.js";
export {
  type EffectiveSettings,
  effectiveSettings,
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
  type AskDaptyPolicy,
  askDaptyPolicy,
  BUILT_IN_ASK_DAPTY,
  caseRetentionDays,
  classifierSendsNames,
  customModelsAllowed,
  disabledRules,
  domConfigRetentionDays,
  domReadinessV2Enabled,
  hasAllowList,
  isLoopbackHost,
  mcpBridgeAllowed,
  ORG_POLICY_DEFAULTS,
  type OrgPolicy,
  type OrgPolicyPreset,
  type OrgPolicyState,
  orgPolicyStateOf,
  originOf,
  parseOrgPolicy,
  personalKeysAllowed,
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
// Links to Apty's KB cards (check rules name them by page id)
export { type KbAptyVersion, kbCardUrl } from "./kb/card-url.js";
// Generic Storage
export type {
  BaseKeyValueStorage,
  KeyValueStorage,
  WatchCallback,
} from "./storage/index.js";
export { InMemoryStorage } from "./storage/memory.js";
export { stem } from "./text/stem.js";
export {
  analyze as kbTerms,
  containsPhrase as kbContainsPhrase,
  NOT_A_SETTING,
  namedPhrases,
} from "./text/terms.js";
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
export { canonicalJson } from "./utils/canonical-json.js";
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
