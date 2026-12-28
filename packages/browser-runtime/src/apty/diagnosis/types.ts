/**
 * Shapes shared by the check packs: what the loader hands over, and the one
 * result every pack returns. A result carries English text for the model and
 * the transcript, and rule IDs plus parameters for the card to localize.
 */

import type {
  AptyVersion,
  CaseRunResult,
  ChecklistRow,
  HandoffId,
  ItemDrop,
  ItemKind,
  LocalOnlyValue,
  MirrorFault,
  RegexOutcome,
  rules,
  VersionNote,
} from "@apty/agent-core";
import type { AskDaptySummary } from "../ask-dapty/case.js";
import type { ClientUpdate } from "../probes/client-update.js";
import type { PagePresence } from "../probes/page-readers.js";
import type { DaptyEvidenceSummary } from "./dapty-evidence.js";

export type ContentKind = ItemKind;

export interface KindSpec {
  file: string;
  /** The segment.json array that lists this kind by `sourceId`. */
  segmentField: string;
  label: string;
}

export const KINDS: Record<ContentKind, KindSpec> = {
  workflow: {
    file: "workflow.json",
    segmentField: "workflowIds",
    label: "workflow",
  },
  tooltip: {
    file: "tooltip.json",
    segmentField: "tooltipIds",
    label: "tooltip",
  },
  launcher: {
    file: "launcher.json",
    segmentField: "launcherIds",
    label: "launcher",
  },
  announcement: {
    file: "announcement.json",
    segmentField: "announcementIds",
    label: "announcement",
  },
  validation: {
    file: "validation.json",
    segmentField: "validationIds",
    label: "validation",
  },
  checklist: {
    file: "checklist.json",
    segmentField: "checklistIds",
    label: "checklist",
  },
  knowledgeContent: {
    file: "knowledge-content.json",
    segmentField: "knowledgeContentIds",
    label: "knowledge content item",
  },
};

export type FileStatus =
  | "ok"
  | "empty"
  | "http_error"
  | "not_observed"
  | "failed"
  | "pending"
  | "body_denied"
  | "body_unavailable"
  | "too_large_to_redact"
  /** The content host answered, but the Agent did not use the body; `detail` says why. */
  | "not_read"
  | "unparsable";

export interface LoadedFile {
  name: string;
  status: FileStatus;
  httpStatus?: number;
  json?: unknown;
  /** The deny-list entry, the Client's reason for a missing body, or a request error. */
  detail?: string;
  /** A replayed body that was not JSON: `failed`, not `unparsable`, so the phase-3 "failed (The body is not JSON.)" wording stays. */
  notJson?: boolean;
  /** Items the player drops when it parses the file, the rest kept (SE flow WP4). */
  dropped?: ItemDrop[];
  /** Why the player reads the whole file as empty. */
  wholeFileRejected?: MirrorFault & { index?: number };
  /** A part of the file that falls back to the player's defaults. */
  defaulted?: MirrorFault;
  /**
   * A script or style sheet's raw text (`segment-js.js`, `custom-js.js`,
   * `custom-css.css`), for the checks on the device only: never shown in a
   * row or sent to a model (A8).
   */
  text?: string;
  /**
   * The screen token values the redaction blanked in `json` (owner Q2), for
   * the screen checks on the device only through `localJsonOf`.
   */
  localOnly?: LocalOnlyValue[];
}

export type RestrictionReach = "every" | "not-every" | "invalid" | "unknown";

export interface ClientEvidence {
  connection: { ok: true } | { ok: false; failure: string; message: string };
  /** Every resource name the Client reported, to tell a 4.x tenant from a 5.x one. */
  observedNames: string[];
  files: Record<string, LoadedFile>;
  /** The files came from the page's network capture (KB-RAG K15). */
  fromCapture?: boolean;
  /** The `env-<id>` segment of the content files' path. */
  envId?: string;
  /** The `tenant-<id>` segment of the content files' path. */
  tenantId?: string;
  /** How many Apty environments the calls came from, when more than one; the files are the newest one's. */
  environments?: number;
  /** Read from Apty's content CDN, because the Client does not report its calls. */
  fromCdn?: boolean;
  /** Fetched by the Agent for the IDs pinned for the case (replay), not for what the page shows. */
  fromReplay?: boolean;
  /**
   * The SE gave the tenant, application and environment (WP15, owner
   * decision 2026-12-03): app-urls.json is not read and the page's address
   * is not matched.
   */
  idsGiven?: { applicationId: string; environmentId: string };
  /** The Apty version of the context pinned for a replay. */
  replayVersion?: "4.x" | "5.x";
  /** The player's release (5.x "5.4.1", 4.x "4.29.17"), when the page, the installed Client or the SE gives it (WP17 C-1). */
  playerRelease?: string;
  /** The 5.x player's presence on the tab (WP17 C-8, C-9), when the tab could be read. */
  presence?: PagePresence;
  /** ADM5-03: the Ignore DOM events patterns run in the regex worker on the page's `<html>` and `<body>` attributes, keyed pattern NUL value. */
  ignoreDomRegex?: Record<string, RegexOutcome>;
  /** ADM5-02: the installed 5.x Client's version against its update file, once `management` is granted. */
  clientUpdate?: ClientUpdate;
  /** The version of the player the page shows, when its files could not be read (SE flow WP3). */
  pageVersion?: "4.x" | "5.x";
  /** The environment URL patterns run as RegExps in the regex worker for one page (`regex-outcomes.ts`). */
  regex?: { pageUrl: string; outcomes: Record<string, RegexOutcome> };
  /**
   * Each 5.x restriction pattern against every environment URL of the
   * application, a star filled two ways (P0-11): `every` hides the widget on
   * every page of it.
   */
  restrictionReach?: Record<string, RestrictionReach>;
  /** Each validation's format compiled in the regex worker, by pattern (V5-09, D-12). */
  validatorRegex?: Record<string, RegexOutcome>;
  /** rule.json evaluated on the page (SE flow WP5, `rule-results.ts`). */
  ruleEval?: RuleEvaluation;
  /** A-10: more than one application matches the page (`other-applications.ts`). */
  otherApplications?: OtherApplications;
  /** ENV4-01, ENV5-01: the environment the SE named beside the page's own (`environment-diff.ts`). */
  environmentDiff?: EnvironmentDiff;
}

/** One file of two environments: item names, or for a script which side lacks it. */
export interface EnvironmentFileDiff {
  onlyHere: string[];
  onlyOther: string[];
  changed: string[];
  script?: "none-here" | "none-there" | "different";
}

export interface EnvironmentDiff {
  applicationId: string;
  here: { id: string; name: string };
  other: { id: string; name: string };
  /** Undefined for a file not read in both. */
  files: Record<string, EnvironmentFileDiff | undefined>;
}

/** The applications matching the page, in the player's order, and the second one's list when it was read. */
export interface OtherApplications {
  pageUrl: string;
  matching: { applicationId: string; environmentId: string }[];
  second?:
    | { file: string; read: false }
    | { file: string; read: true; named: boolean };
}

/** One rule pass on the page, as the player would run it there. */
export interface RuleEvaluation {
  pageUrl: string;
  results: Record<string, rules.Tri>;
  traces: Record<string, rules.ConditionTrace[]>;
  names: Record<string, string>;
  /** The rule whose pattern is invalid: the player fails every rule in the pass. */
  invalid?: {
    id: string;
    name?: string;
    /** The player's release is not known, and from 5.2.5 only that rule fails. */
    releaseUnknown?: boolean;
  };
  /** From player 5.2.5: the rules whose pattern is invalid, each false on its own. */
  invalidRules?: string[];
  /** The rules this release decides the other way than a fixed one, by the defects that do it. */
  defects?: Record<string, rules.PlayerDefect[]>;
  /** The rules the player's dev-mode panel decides otherwise than the Agent, or that only it decides. */
  player?: Record<string, { agent: rules.Tri; says: boolean }>;
  /** The names the panel lists as connected, when it is open. */
  connected?: { segments?: string[]; rules?: string[] };
}

export type RuleId =
  | "CNV-00"
  | "CNV-V5"
  | "CNV-01"
  | "CNV-02"
  | "CNV-03"
  | "CNV-04"
  | "CNV-05"
  | "CNV-06"
  | "CNV-07"
  | "CNV-08"
  | "CNV-09"
  | "CNV-10"
  | "CNV-11"
  | "CNV-12"
  | "CNV-13"
  | "WNV-00"
  | "WNV-01"
  | "WNV-02"
  | "WNV-03"
  | "WNV-04"
  | "WNV-05"
  | "WNV-06"
  | "WNV-07"
  | "WNV-08"
  | "WNV-09"
  | "WNV-10"
  | "W4X-00"
  | "W4X-01"
  | "W4X-02"
  | "W4X-03"
  | "W4X-04"
  | "W4X-05"
  | "W4X-06"
  | "C4X-00"
  | "C4X-01"
  | "C4X-02"
  | "C4X-03"
  | "C4X-04"
  | "C4X-05"
  | "C4X-06"
  | "LOG-00"
  | "LOG-01"
  | "LOG-02"
  | "LOG-03a"
  | "LOG-03b"
  | "LOG-04"
  | "LOG-05"
  | "LOG-06"
  | "LOG-07"
  | "LOG-08"
  | "LOG-09"
  | "LOG-10"
  | "LOG-11"
  | "LOG-12"
  | "LOG-13"
  | "LOG-14"
  | "LOG-15"
  | "LOG-16"
  | "LOG-17"
  | "LOG-18"
  | "LOG-19"
  | "LOG-20"
  | "LOG-21"
  | "SEL-00"
  | "SEL-01"
  | "SEL-02"
  | "SEL-03"
  | "SEL-04"
  | "SEL-05"
  | "SEL-06"
  | "SEL-07"
  | "SEL-08"
  | "SEL-09"
  | "SEL-10"
  | "SEL-11"
  | "SEL-12"
  | "SEL-13"
  | "SEL-14"
  | "SEL-15"
  | "SEL-16"
  | "SEL-17"
  | "SEL-18"
  | "SEL-19"
  | "LD4-D-43"
  | "LD5-05"
  | "AT4-01"
  | "AT5-06"
  | "SB4-02"
  | "SB4-01"
  | "SB5-02"
  | "SB5-01"
  | "LAY4-04"
  | "LAY4-03"
  | "LAY4-02"
  | "LAY4-01"
  | "LAY5-04"
  | "LAY5-02"
  | "LAY5-01"
  | "TH4-08"
  | "TH4-07"
  | "TH4-06"
  | "TH4-05"
  | "TH4-04"
  | "TH4-03"
  | "TH4-02"
  | "TH4-01"
  | "TH5-07"
  | "TH5-06"
  | "TH5-05"
  | "TH5-04"
  | "TH5-03"
  | "TH5-02"
  | "TH5-01"
  | "REL4-06"
  | "REL4-05"
  | "REL4-04"
  | "REL4-03"
  | "REL4-02"
  | "REL4-01"
  | "REL5-08"
  | "REL5-07"
  | "REL5-06"
  | "REL5-05"
  | "REL5-04"
  | "REL5-03"
  | "REL5-02"
  | "REL5-01"
  | "CAP-01"
  | "CAP-02"
  | "CAP-03"
  | "CAP-04"
  | "CAP-05"
  | "CAP-06"
  | "CAP-07"
  | "DOM-00"
  | "DOM-01"
  | "DOM-02"
  | "DOM-03"
  | "DOM-04"
  | "DOM-05"
  | "DOM-06"
  | "DOM-07"
  | "DAP-00"
  | "DAP-01"
  | "DAP-02"
  | "DAP-03"
  | "DAP-04"
  | "DAP-05"
  | "DAP-06"
  | "SCH-01"
  | "SCH-02"
  | "SCH-03"
  | "SCH-04"
  | `LD4-${string}`
  | `FL4-${string}`
  | `AT4-${string}`
  | `FR4-${string}`
  | "ST5-01"
  | "ST5-02"
  | "LC5-01"
  | "AT5-01"
  | "AT5-02"
  | "AT5-03"
  | "AT5-04"
  | "AT5-05"
  | "LD5-01"
  | "LD5-02"
  | "LD5-03"
  | "LD5-04"
  | "LC5-02"
  | "LC5-03"
  | "LC5-04"
  | "LC5-05"
  | "LD5-CSP-01"
  | "LD5-CSP-02"
  | "LD5-CSP-03"
  | "LD5-CSP-04"
  | "LD5-CSP-05"
  | "LD5-CSP-06"
  | "LD4-CSP-01"
  | "ST5-03"
  | "ST5-04"
  | "ST5-05"
  | "ST5-06"
  | "ST5-07"
  | "LI5-01"
  | "LI5-02"
  | "ST5-08"
  | "ST5-09"
  | "ST5-10"
  | "ST5-11"
  | "ST5-12"
  | "FL4-F4-92"
  | "FL4-F4-93"
  | "SPA4-01"
  | "SPA5-01"
  | `LD5-${string}`
  | `LC5-${string}`
  | `ST5-${string}`
  | `LI5-${string}`
  | `UH5-${string}`
  | `UH4-${string}`
  | `WNV-W5-${string}`
  | `AT5-W5-${string}`
  | `CTX4-${string}`
  | `CTX5-${string}`
  | `SCR-${string}`
  | `OVR-${string}`
  | `TP5-${string}`
  | `LN5-${string}`
  | `VD5-${string}`
  | `TP4-${string}`
  | `LN4-${string}`
  | `VD4-${string}`
  | `AN5-${string}`
  | `CL5-${string}`
  | `KC5-${string}`
  | `WL5-${string}`
  | `LO5-${string}`
  | `AN4-${string}`
  | `KC4-${string}`
  | `ON4-${string}`
  | `LO4-${string}`
  | `AC4-${string}`
  | `TH4-${string}`
  | `TH5-${string}`
  | "FL4-F4-94"
  | "FL4-F4-95"
  | "LD4-COEX-01"
  | "LD5-COEX-01"
  | "LD5-FRM5-01"
  | "DV5-01"
  | "DV5-02"
  | "DV4-01"
  | "ENV4-01"
  | "ENV5-01";

export type GateId =
  | "data"
  | "version"
  | "environment"
  | "published"
  | "flags"
  | "segments"
  | "segment-consistency"
  | "widget-audience"
  | "visibility-rule"
  | "language"
  | "page"
  | "environment-match"
  | "restriction"
  | "client-logs"
  | "client-calls"
  | "page-console"
  | "element"
  | "lookup"
  | "selector-values"
  | "screen"
  | "frames"
  | "shadow-dom"
  | "virtualized"
  | "overlays"
  | "duplicate-ids"
  | "automatic-selection"
  | "chat-available"
  | "chat-call"
  | "chat-origin"
  | "chat-answer"
  | "chat-suggestions"
  | "schema"
  | "steps"
  | "start-step"
  | "auto-trigger"
  | "auto-trigger-rule"
  | "auto-trigger-frequency"
  | "auto-trigger-dialog"
  | "load-app-data"
  | "load-environment"
  | "load-theme"
  | "load-player-version"
  | "load-player-presence"
  | "load-locales"
  | "permalink"
  | "launcher"
  | "launch-gate"
  | "step-timing"
  | "step-advance"
  | "step-frames"
  | "step-split"
  | "step-element-conditions"
  | "list-name"
  | "list-label"
  | "step-screen-token"
  | "capture";

export type GateStatus = "pass" | "fail" | "unknown" | "info";

export type GateReason =
  | "filesRead"
  | "ignoreRulesDoNotParse"
  | "captureOpaqueFrame"
  | "captureAptyUi"
  | "captureNoInputField"
  | "captureCssHidden"
  | "captureCovered"
  | "captureDrawing"
  | "captureVisible"
  | "captureNotInView"
  | "captureAptyUiCover"
  | "capturePicks"
  | "ignoreDomAncestor"
  | "ignoreDomUnchecked"
  | "ignoreDomClear"
  | "captureLandsElsewhere"
  | "captureReplayPartial"
  | "captureBehindLayer"
  | "captureNoScreenToken"
  | "captureDigitId"
  | "capturePositional"
  | "captureBareAttribute"
  | "captureStable"
  | "captureIgnoreRemoves"
  | "captureIgnoreRemovesDynamic"
  | "captureDiffers"
  | "captureSame"
  | "captureNotRead"
  | "captureNoConfig"
  | "captureStudioSide"
  | "itemDropped"
  | "segmentMatched"
  | "segmentsFalse"
  | "segmentsUndecided"
  | "visibilityTrue"
  | "visibilityFalse"
  | "visibilityRuleMissing"
  | "visibilityUndecided"
  | "rulePassInvalid"
  | "fileRejected"
  | "segmentDropped"
  | "ruleDropped"
  | "appUrlsFailed4x"
  | "envRegexInvalid4x"
  | "playerOff4x"
  | "widgetOff4x"
  | "flowHidden4x"
  | "appUrlsFromSnippet4x"
  | "appDataOtherApp4x"
  | "appDataIncomplete4x"
  | "widgetForAll4x"
  | "widgetSegments4x"
  | "widgetSegmentsOrNone4x"
  | "flowsFromServer4x"
  | "flagsUnread4x"
  | "flowLocales4x"
  | "flowInNoSegment4x"
  | "flowSegments4x"
  | "ruleNotInRules4x"
  | "ruleDecides4x"
  | "flowSteps4x"
  | "flowStepsUnread4x"
  | "stepsFromServer4x"
  | "clientUnreachable"
  | "aptyDataUnread"
  | "notObserved"
  | "emptyList"
  | "httpError"
  | "requestFailed"
  | "pending"
  | "denied"
  | "bodyUnavailable"
  | "notRead"
  | "unparsable"
  | "version4x"
  | "envLoaded"
  | "envUnknown"
  | "found"
  | "notPublished"
  | "severalMatch"
  | "flagsOk"
  | "flagsFail"
  | "noSegments"
  | "allInactive"
  | "rulesMissing"
  | "mustMatch"
  | "segmentsUnread"
  | "oneSided"
  | "widgetForAll"
  | "widgetLimited"
  | "widgetDisjoint"
  | "appDataUnread"
  | "noVisibilityRule"
  | "visibilityRule"
  | "localeFound"
  | "localeEnglish"
  | "localeMissing"
  | "appUrlsEmpty"
  | "tenantNotPublished"
  | "appUrlsRejected"
  | "pageUnknown"
  | "pageRead"
  | "envMatch"
  | "noEnvMatch"
  | "envTooSpecific"
  | "severalEnvMatch"
  | "envRegexOnly"
  | "envRegexFlip"
  | "envRegexInvalid"
  | "envRegexInvalidNoMatch"
  | "envRegexUnchecked"
  | "envRegexUnchecked4x"
  | "emptyPatternMatch"
  | "otherEnvLoaded"
  | "snippetNoRelease"
  | "snippetOtherEnv"
  | "envVisibilityRule"
  | "widgetOtherUsers"
  | "widgetNoActiveSegment"
  | "widgetNoSegmentChosen"
  | "widgetDisplayNone"
  | "widgetEnvNoSetting"
  | "widgetEnvUnknown"
  | "widgetDisplayVersionGated"
  | "widgetAppLevelIgnored"
  | "widgetFollowsProduction"
  | "widgetMirrorPending"
  | "ambiguousSelectors"
  | "framePathOther"
  | "jquerySyntax"
  | "widgetSegmentsMissing"
  | "restrictionPatterns"
  | "restrictedHere"
  | "restrictionClear"
  | "restrictionInvalid"
  | "restrictionWholeApp"
  | "logsUnavailable"
  | "pageConsoleUnavailable"
  | "noPageConsole"
  | "noKnownMessage"
  | "noActiveApplication"
  | "fetchOrParseError"
  | "noMatchingVersion"
  | "workflowUnavailable"
  | "userPreferenceNotSaved"
  | "windowScriptSilent"
  | "letzNavApiMissing"
  | "scriptTimedOut"
  | "applicationScriptFailed"
  | "operationGaveUp"
  | "ruleScriptFailed"
  | "segmentScriptFailed"
  | "segmentsNotDetected"
  | "stepElementNotFound"
  | "stepsUnavailable"
  | "cdnFallback"
  | "playerCrashed"
  | "snippetLoadFailed"
  | "errorsLogged"
  | "callsOk"
  | "contentCallsFailed"
  | "otherCallsFailed"
  | "no404FromApty"
  | "apty404s"
  | "cspBlockedApty"
  | "cspBlockedOther"
  | "aptyResourceFailed"
  | "kindHasNoElement"
  | "itemNotNamed"
  | "stepFileMissing"
  | "stepNotFound"
  | "noElement"
  | "floatingStep"
  | "activeFieldEmpty"
  | "codeSelector"
  | "noPageToProbe"
  | "framesUnreadable"
  | "invalidSelector"
  | "cssRejected"
  | "frameScope"
  | "framePathDepth"
  | "shadowScope"
  | "brokenShadowHost"
  | "closedShadowRoot"
  | "closedShadowScope"
  | "shadowHostNotUpgraded"
  | "shadowHostNoRoot"
  | "shadowHostFallback"
  | "shadowChangesUnwatched"
  | "shadowChangesWatched"
  | "framesSilent"
  | "noMatch"
  | "noMatchHere"
  | "severalMatches"
  | "notRendered"
  | "outOfView"
  | "outOfViewHandled"
  | "oneMatch"
  | "dynamicValue"
  | "languageBound"
  | "elementRead"
  | "screenGated"
  | "screenTokenIgnored"
  | "screenTokenConstantMatch"
  | "screenTokenConstantOther"
  | "screenTokenUnchecked"
  | "auditUnavailable"
  | "auditScore"
  | "framesNotInspected"
  | "framesInspected"
  | "shadowRoots"
  | "noShadowRoots"
  | "virtualizedLists"
  | "noVirtualizedLists"
  | "frameSelectors"
  | "coveredElements"
  | "noCoveredElements"
  | "duplicateIds"
  | "noDuplicateIds"
  | "manualSelectors"
  | "automaticSelectors"
  | "daptyNotObserved"
  | "daptyRead"
  | "aiAssistantOff"
  | "aiAssistantOn"
  | "aiAssistantSelfHosted"
  | "chatCallNotSeen"
  | "chatCallFailed"
  | "chatCallHttp"
  | "chatCallOk"
  | "chatOriginExtension"
  | "chatOriginUnchecked"
  | "chatOriginAnswered"
  | "chatOriginUnknown"
  | "chatOriginAllowed"
  | "chatOriginRejected"
  | "daptyNoAnswer"
  | "daptyErrorReply"
  | "daptyGaveUp"
  | "daptyGenericError"
  | "daptyAnswered"
  | "suggestionsNone"
  | "suggestionsMissing"
  | "suggestionsOpen"
  | "suggestionsLaunch"
  | "stepsRead"
  | "stepsUnread"
  | "stepsEmpty"
  | "stepsNotPublished"
  | "stepOrderGap"
  | "startStepEntry"
  | "startStepFirst"
  | "startStepNone"
  | "startOnOtherPage"
  | "noStepHere"
  | "autoTriggerSteps"
  | "autoTriggerNone"
  | "autoTriggerOther"
  | "autoTriggerNoTarget"
  | "autoTriggerUnused"
  | "autoTriggerRuleTrue"
  | "autoTriggerRuleFalse"
  | "autoTriggerRuleUndecided"
  | "autoTriggerEveryTime"
  | "autoTriggerNoRecord"
  | "autoTriggerDue"
  | "autoTriggerSpent"
  | "autoTriggerUserUnread"
  | "autoTriggerRestricted"
  | "autoTriggerRestrictedHere"
  | "autoTriggerDialog"
  | "appDataMissing"
  | "themeFound"
  | "themeNotInApp"
  | "localesEnabled"
  | "localesNoneEnabled"
  | "localesMissing"
  | "localeStringsMissing"
  | "localeStringsBroken"
  | "localesDropped"
  | "localesBroken"
  | "localeNoCode"
  | "localesUnread"
  | "themeSystem"
  | "themeMissing"
  | "oldPlayerDropsFiles"
  | "oldPlayerVersionUnknown"
  | "playerAbsent"
  | "playerTwice"
  | "windowScriptDead"
  | "presenceUnsure"
  | "envNothingPublished"
  | "permalinkNotWorkflow"
  | "permalinkOther"
  | "permalinkOpens"
  | "permalinkAutopilotOff"
  | "autopilotLinkOnly"
  | "launchersTarget"
  | "launchersNone"
  | "launchGate"
  | "stepWaitOptional"
  | "stepWaitBroken"
  | "stepWaitLong"
  | "stepWaitTooShort"
  | "stepWaitTooShortByRelease"
  | "stepWaitBrokenByRelease"
  | "stepWaitOptionalByRelease"
  | "stepAppearedLate"
  | "stepAppearedLateByRelease"
  | "stepAppearedInTime"
  | "stepNotSeenInWatch"
  | "stepUnreadInWatch"
  | "stepAdvance"
  | "stepInFrames"
  | "stepSplit"
  | "stepElementConditions"
  | "listTextMissing"
  | "listUnderLabel"
  | "stepScreenToken"
  | "stepScreenUnguarded"
  | "stepContainerScore"
  | "stepContainersNone"
  | "stepScreenConstantMatch"
  | "stepScreenConstantOther"
  | "splitJumpMissing"
  | "splitHandOffMissing"
  | "flagsListOnly"
  | "rulePaused";

export type NextCheck =
  | "fixConnection"
  | "studioLog"
  | "fixOwnRead"
  | "reload"
  | "readStatus"
  | "fixRequest"
  | "waitForLoad"
  | "denyList"
  | "bodyLimit"
  | "fileNotRead"
  | "openResponse"
  | "caseOnPage4x"
  | "evidence4x"
  | "flagsUnread4x"
  | "nameItem"
  | "whichOne"
  | "testAsMember"
  | "askPlayerVersion"
  | "openAppPage"
  | "comparePatterns"
  | "askRegexFlag"
  | "removalTest"
  | "readConsoleText"
  | "openItems"
  | "sendSupport"
  | "runInConsole"
  | "openItemPage"
  | "reloadAndRetest"
  | "playWorkflow"
  | "nameStep"
  | "checkTiming"
  | "checkStepTiming"
  | "askDapty"
  | "checkKb"
  | "clickAsUser"
  | "checkVisibilityRule"
  | "checkStartStep"
  | "checkAutoTrigger"
  | "checkOpenRows"
  | "checkEnvironmentId"
  | "afterPublish";

export type NotChecked =
  | "membership"
  | "runtime-rules"
  | "widget-css"
  | "extension-page-console"
  | "cors"
  | "element-timing"
  | "closed-shadow-roots"
  | "screen-token"
  | "canvas"
  | "kb-contents"
  | "suggestion-ids"
  | "player-filters-4x";

export type PackId =
  | "content-not-visible"
  | "widget-not-visible"
  | "logs-and-errors"
  | "element-not-found"
  | "page-readiness"
  | "dapty-conversation";

/** One console or log line, already redacted. */
export interface LogLine {
  level: string;
  message: string;
  /** For page lines, what the bridge saw: console, csp-violation, resource-error. */
  source?: string;
}

/** What the logs pack reads: the Client's logs and calls, and the page's console. */
export interface LogEvidence {
  connection: ClientEvidence["connection"];
  /** The tab's Apty version, for when no call of the Client tells it. */
  version?: AptyVersion;
  clientLogs:
    | { ok: true; lines: LogLine[] }
    | { ok: false; failure: string; message: string };
  /** The Client's calls by file name, with no URL: only the host is kept, to tell its own from others. */
  calls: Array<{
    name: string;
    host: string;
    status?: number;
    failed?: boolean;
    errorText?: string;
  }>;
  /** Undefined when no web page is open in the conversation's tab. */
  page?:
    | { ok: true; lines: LogLine[]; framesRead: number; framesDisabled: number }
    | { ok: false; code: string; message: string };
}

export type Params = Record<string, string | number>;

export interface GateResult {
  id: GateId;
  status: GateStatus;
  ruleId: RuleId;
  /** Why the gate came out this way, keyed for the card's strings. */
  reason: GateReason;
  params: Params;
  detail: string;
  evidence: string[];
  cardPageId: string;
  /** Where a content-file gate read its files: the Client's record, the page's capture, or the Agent's own fetch of the published file. */
  source?: FileSource;
}

export type FileSource = "client" | "capture" | "agent";

export interface Cause {
  ruleId: RuleId;
  cardPageId: string;
  params: Params;
  summary: string;
  fix: string;
  evidence: string[];
  /** The summary and fix are shown as they are: a case's cause carries no values for the card's own text. */
  asWritten?: true;
}

export type VerdictStatus =
  | "cause_found"
  | "candidates"
  | "no_cause_in_data"
  | "no_data"
  | "out_of_scope";

export interface Verdict {
  status: VerdictStatus;
  headline: string;
  causes: Cause[];
  /** The one check that would decide what the files cannot (P4). */
  nextCheck?: NextCheck;
  /** How long the player looks for the step's element, for `checkStepTiming`. */
  stepWait?: string;
}

export interface ScanRow {
  name: string;
  sourceId: string;
  blockers: Array<"hidden" | "no-name" | "inactive-segments" | "dropped">;
}

/** What a click on one of Dapty's suggestions would do, by the files. */
export interface DaptyRow {
  name: string;
  type?: "workflow" | "knowledge_content";
  sourceId?: string;
  /**
   * `launches`: published here with no visibility rule; `rule`: launches
   * only if its visibility rule passes; `missing`: not published here, so
   * nothing opens; `ambiguous`: several items carry the name; `unchecked`:
   * its file could not be read.
   */
  status: "launches" | "rule" | "missing" | "ambiguous" | "unchecked";
  rule?: string;
  /** Hidden from the widget's list, which a launch from Dapty does not check. */
  listHidden?: boolean;
}

/** The Ask Dapty conversation a result was read from, for the card. */
export interface DaptySummary {
  source: "client" | "har" | "page" | "cdn" | "widget-dom";
  turns: number;
  /** Redacted and cut short. */
  lastQuestion?: string;
  suggestions: DaptyRow[];
  /** Suggestions are names from the chat panel, matched by name. */
  namesOnly: boolean;
  /** Why the stored chat with ids could not be read instead. */
  storedChatUnread?: "apty-id" | "no-user-value";
}

/** One condition of an item's rule, as published, and its result on this page. */
export interface ItemRuleCondition {
  /** `source.key` ("localStorage.role"), or "custom script" with no code. */
  type: string;
  operator: string;
  /** The compared value, masked by the redaction mode; empty for a predicate. */
  value: string;
  result: boolean | "unknown";
  /** Why it is not decided. */
  why?: string;
}

/** A rule that decides an item's showing (a rule question, item 2 of PR 139). */
export interface ItemRule {
  role: "visibility" | "segment" | "entryPoint";
  name: string;
  result: boolean | "unknown";
  why?: string;
  conditions: ItemRuleCondition[];
}

export interface DiagnosisResult {
  packId: PackId;
  /** K27, F4: the site the check ran on, as `siteKeyOf(host)`; never the host itself. */
  siteKey?: string;
  /** The KB card the rules come from, and how far they were verified. */
  cardPageId: string;
  verifiedOn: string;
  /** The Apty version the pack's rules come from; its cards live in that version's space. Absent: 5.x. */
  aptyVersion?: "4.x" | "5.x";
  /** `name` is the item's own name when the query resolved to exactly one. */
  subject: {
    kind: ContentKind | "widget" | "logs" | "page" | "dapty";
    query?: string;
    /** The language the message named, as a code ("fr"), for the language gate. */
    language?: string;
    name?: string;
    matched: string[];
  };
  gates: GateResult[];
  verdict: Verdict;
  /** The player's release the files or the page gave (5.x "5.4.1", 4.x "4.29.17"). */
  playerRelease?: string;
  /** Never "confirmed" while the rules are verified from code only (P2). */
  confidence: "likely" | "possible" | "unknown";
  files: Array<{ name: string; status: FileStatus; httpStatus?: number }>;
  notChecked: NotChecked[];
  scan?: {
    total: number;
    rows: ScanRow[];
    /** segment.json could not be read, so no row counts its segments. */
    segmentsUnread?: boolean;
  };
  dapty?: DaptySummary;
  /** The content files came from Apty's content CDN, as the Apty Client does not report its calls. */
  filesFromCdn?: boolean;
  /**
   * Owner C15: the feature asked about does not exist in this version; no
   * check ran, so nothing here is a finding.
   */
  notInVersion?: VersionNote;
  /** The content files were read from the page's network capture (KB-RAG K15). */
  filesFromCapture?: boolean;
  /** The content files were fetched by the Agent for IDs pinned for the case. */
  filesFromReplay?: boolean;
  /**
   * Ask Dapty only, when the chat answered it without the model: how each
   * source was read, as counts and reasons, for the evidence bundle. Never
   * in the transcript or a tool result the model reads.
   */
  daptyEvidence?: DaptyEvidenceSummary;
  /** SE flow WP11: Ask Dapty's row, guidance and the cards gate; for the SE, never in the transcript. */
  askDapty?: AskDaptySummary;
  /** SE flow WP10: the case run's one result for a workflow symptom (rows, issues, candidates, not checked). */
  caseRun?: CaseRunResult;
  /** Owner U-1: every row the checks streamed, settled and masked, kept above the result. */
  checklist?: ChecklistRow[];
  /** A question about the item's rules: each rule as published and its result on this page. */
  itemRules?: ItemRule[];
  /** The question only asked what the item's rules are. */
  rulesAsked?: true;
  /** The complaint is too much of it: it shows too widely, starts too often, or its script runs too often. */
  excess?: "shown" | "often" | "script";
  /** No item has the name as typed: the item checked is the only one whose name contains it. */
  namedAs?: { typed: string; name: string; nearest?: true };
  /** Hand-off topics the message also mentions: shown below the result, which stays the answer. */
  alsoHandoffs?: HandoffId[];
  /** The item checked, taken because no other of its kind is published; the message does not name it. */
  onlyOne?: string;
  /** The kind the message calls the item: none of that kind has the name, and one of the kind checked does. */
  saidKind?: ContentKind;
}
