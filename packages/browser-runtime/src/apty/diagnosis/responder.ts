import {
  type AptyVersion,
  type AskDaptyOutcome,
  CASE_HEADLINES,
  CASE_SYMPTOMS,
  type CaseCause,
  type CaseRunResult,
  type ChecklistRow,
  classifierSendsNames,
  clientRelease4x,
  disabledRules,
  ENABLED_SYMPTOMS,
  groupsFine,
  groupsForVersion,
  hidesTheRest,
  type Intake,
  type IntakeIds,
  isLocalAnswer,
  KB_NO_CARD_INSTRUCTION,
  type LocalAnswer,
  type LocalResponder,
  leftToDo,
  namedFileVersion,
  pausedCaseRun,
  pausedRow,
  type RunCheckRequest,
  type SelectorRef,
  type SymptomId,
  settledAnswer,
  siteKeyOf,
  symptomsForVersion,
  type TabVersionSource,
  type TurnDecision,
  USER_GROUPS,
  VERSION_NAMED,
  type VersionNote,
  versionNoteText,
  withRow,
} from "@apty/agent-core";
import {
  ASK_AI_PACK,
  ASK_AI_TOOL,
  askAiRun,
  askAiTranscript,
} from "../../answer/ask-ai.js";
import type { AskAiSlot } from "../../answer/runner.js";
import { siteHostOf } from "../../conversation/site-host.js";
import {
  hasSymptomWord,
  isBareHowTo,
  looksLikeProductQuestion,
} from "../../kb/kb-intent.js";
import {
  type KbTabVersion,
  kbVersionForHost,
  kbVersionSourceForHost,
  rememberKbVersion,
  resolveKbVersionFromClient,
  touchKbVersion,
  whenKbVersionsLoaded,
} from "../../kb/kb-version.js";
import { loadSettings } from "../../runtime/effective-settings.js";
import { askDaptyKbOf, loadOrgPolicy } from "../../runtime/org-policy.js";
import { getRedactionMode, redactText } from "../../runtime/redaction-mode.js";
import { applyResultPrivacy } from "../../runtime/result-privacy.js";
import { currentValuePolicy } from "../../runtime/value-policy.js";
import {
  ASK_DAPTY_RETRY_PACK,
  ASK_DAPTY_RETRY_TOOL,
  type AskDaptySummary,
  asksDaptyFor,
  runCaseAskDapty,
} from "../ask-dapty/case.js";
import { createAskDaptyAsker } from "../ask-dapty/client.js";
import {
  chosenKindOf,
  lastCaseOf,
  previousCaseRows,
  rememberCase,
  rememberCaseAskDapty,
  rememberCaseRows,
  rememberChosenKind,
  runCase4x,
  runCase5x,
  runWidgetPage,
} from "../case-run/case-answer.js";
import { caseIntake } from "../case-run/case-intake.js";
import { rememberCaseIds } from "../case-run/known-ids.js";
import {
  contextRow,
  createRowChannel,
  keptChecklist,
  loadRow,
} from "../case-run/rows.js";
import { noteSaid } from "../case-run/said-ids.js";
import { readUserFile } from "../case-run/user-file.js";
import { getAptyIntegrationConfig } from "../config.js";
import type { DomHealthAuditOutcome } from "../dom-health.js";
import { tabElementProbeOf } from "../element-probe.js";
import { listObservedResources } from "../extension-network-inspector.js";
import { type Layers, layersOnTab } from "../probes/layers.js";
import {
  type Page4xRead,
  type Page4xRequest,
  readPage4xOnTab,
} from "../probes/page-4x.js";
import { type OpenDialog, pageFacts5xOnTab } from "../probes/page-5x.js";
import {
  type SalesforceFrame,
  salesforceFrameOnTab,
} from "../probes/salesforce-frame.js";
import {
  type ScriptLookups,
  scriptLookupsOnTab,
} from "../probes/script-lookups.js";
import {
  type WorldReadRequest,
  type WorldReads,
  worldReadsOnTab,
} from "../probes/world-reads.js";
import {
  caseSignal,
  onCaseForgotten,
  watchCaseFetches,
} from "../replay/case-replay.js";
import {
  conversationOf,
  readAptyFilesForTab,
  readOtherApplicationList,
  tabOf,
} from "./apty-files.js";
import type { Excess, Look } from "./check-group.js";
import { diagnoseContentNotVisible, filesFor } from "./content-not-visible.js";
import {
  CONTENT_FILES_4X,
  flowNames,
  flowStepsFile,
} from "./content-not-visible-4x.js";
import {
  DAPTY_FILES,
  diagnoseDaptyConversation,
} from "./dapty-conversation.js";
import {
  createDaptyTrace,
  type DaptyTrace,
  summarizeDaptyTrace,
} from "./dapty-evidence.js";
import { loadDaptyFromClient } from "./dapty-loader.js";
import { asksAboutDapty } from "./dapty-route.js";
import { readDaptyFilesForTab, readDaptyForTab } from "./dapty-sources.js";
import type { DaptyEvidence } from "./dapty-types.js";
import {
  diagnoseElementNotFound,
  elementFilesFor,
  type Probe,
  stepFileFor,
  toolElementOf,
} from "./element-not-found.js";
import { answerFileQuestion } from "./file-meaning.js";
import {
  CHECK_ANYWAY_PACK,
  GUIDE_PACK,
  GUIDE_TOOL,
  type GuideSuggestion,
  guideOutput,
  HANDOFF_PACK,
  HANDOFF_TOOL,
  OWN_WORDS_PACK,
  ROUTE_PACK,
} from "./guide.js";
import { type Handoff, handoffOf } from "./handoffs.js";
import { withIgnoreDomRegex } from "./ignore-dom.js";
import {
  identifyItem,
  itemsSaid,
  WHICH_ITEM_TOOL,
  type WhichItemOutput,
  whichItemOutput,
} from "./item-identity.js";
import { FILES_4X, itemRulesOf, itemRulesText } from "./item-rules.js";
import { languageName } from "./languages.js";
import { withStartStepElement5x } from "./launch-element-5x.js";
import { rootFiles5x } from "./load-5x.js";
import { loadClientEvidence } from "./loader.js";
import { loadLogEvidence } from "./log-loader.js";
import { diagnoseLogsAndErrors } from "./logs-and-errors.js";
import {
  answerLookup,
  type LookupQuestion,
  lookupTranscript,
  routeLookup,
} from "./lookup.js";
import {
  type CloseItem,
  closeItemsIn,
  kindFiles,
  kindsOf,
  NAME_FILES_4X,
  NAME_FILES_5X,
  type NamedItem,
  namedItemsIn,
  slipOf,
  typedForSeveral,
  type Version,
} from "./named-item.js";
import {
  jsonOf,
  looks4x,
  playerVersionOf,
  records,
  resolveItems,
  withNamedAs,
} from "./pack-kit.js";
import { NO_PLAYER_HERE } from "./page-match-5x.js";
import { diagnosePageReadiness } from "./page-readiness.js";
import { withPolicyPauses } from "./paused-rules.js";
import { withRegexOutcomes } from "./regex-outcomes.js";
import { restrictionPatterns5x } from "./restriction-5x.js";
import { CLASSIFIER_THRESHOLD, classifyRoute } from "./route-classifier.js";
import {
  isRouteId,
  kindOfRoute,
  type RouteId,
  routeSpec,
} from "./route-ids.js";
import {
  asksAboutRules,
  asksHowTo,
  asksToCheck,
  asksWhatMigrationLeft,
  autoStartSaid,
  bareItemName,
  checkFor,
  checksFor,
  excessOf,
  handoffIn,
  hasKindWord,
  isAboutAllOfKind,
  isAboutMigration,
  isBesideKind,
  kindChoicesIn,
  lookOf,
  mayHoldName,
  namesAptySubject,
  namesGivenIn,
  type Route,
  reportedOf,
  reportsProblem,
  routeCheck,
  routesFor,
  type SymptomRoute,
  saysItsName,
  saysKind,
  symptomOfKind,
  tidied,
  topicAskedIn,
  topicHintedIn,
  topicsBeside,
  widerRoute,
  withWorkflowSymptom,
  workflowFallbackSymptoms,
} from "./router.js";
import { withRuleRegistry } from "./rule-registry.js";
import { withRuleResults } from "./rule-results.js";
import { withSchemaDrops } from "./schema-drops.js";
import { withStepPages5x } from "./step-pages-5x.js";
import { withStepPlay5x } from "./step-play-5x.js";
import { withStepWatch5x } from "./step-watch-5x.js";
import { stepsFileName5x } from "./steps-5x.js";
import {
  type FollowUp,
  followUpIn,
  type LastQuestion,
  problemsIn,
  questionOf,
} from "./turns.js";
import type {
  Cause,
  ClientEvidence,
  ContentKind,
  DiagnosisResult,
  FileSource,
  GateId,
  LoadedFile,
  LogEvidence,
  NextCheck,
  NotChecked,
  RuleId,
} from "./types.js";
import { KINDS } from "./types.js";
import { NOTHING_PUBLISHED_4X } from "./unpublished-4x.js";
import { kindSaid, widelyRead } from "./wide-wording.js";
import {
  diagnoseWidgetNotVisible,
  restrictionStep,
  WIDGET_FILES,
} from "./widget-not-visible.js";
import { WIDGET_FILES_4X } from "./widget-not-visible-4x.js";
import { leadingRoute, problemOnly, reportsTrouble } from "./wording.js";
import type { PageFacts5x } from "./workflow-5x.js";

export const RUN_DIAGNOSIS = "run_diagnosis";

const MAX_SCAN_ROWS_IN_TRANSCRIPT = 30;

/** @internal */
export const NEXT_CHECK_TEXT: Record<NextCheck, string> = {
  fixConnection:
    "Fix the connection to the Apty Client first; this is not evidence about the content.",
  studioLog:
    "Collect Studio's debug log while picking the element again, and send it with the case: what is left is Studio's own state.",
  fixOwnRead:
    "Fix what stopped the Agent reading Apty's files first (the reason is above); this is not evidence about the content.",
  reload: "Reload the problem page, then check again.",
  readStatus:
    "An empty list has several causes (nothing published here, a failed load, a failed schema check): read its status code and the Console next.",
  fixRequest:
    "Open the file's address on this computer (DevTools → Network, filter tenant-). If it doesn't open, the content host is blocked or down here: IT can allow it. If it opens, reload the page and check again.",
  waitForLoad: "Wait for the page to finish loading, then check again.",
  denyList:
    "Remove the entry from Settings > Data handling > body deny list to let this file be checked.",
  bodyLimit:
    "The Client did not keep this body (size limit or eviction). Reload and check again, or paste the file.",
  fileNotRead:
    "The file was not read (the reason is above), so this answer says nothing about what it holds. Send support the file's name and the reason.",
  openResponse: "Open the response and see what the server returned.",
  caseOnPage4x:
    "Not checked here: this check has no 4.x version for this item. Ask about the item in the chat with its page open in this tab: the case's 4.x rows check it.",
  evidence4x:
    "Not checked: what the Assist server has. With the publishing flag off, the 4.x player loads flow.json at start, but reloads its flows from the Assist server after a language change and asks that server for a flow's steps; the Agent never calls it. Get the 4.x evidence below for support.",
  flagsUnread4x:
    "Not checked: where this 4.x player reads the flows from. The feature flags could not be read, so whether it uses flow.json or the Assist server isn't known. Get the 4.x evidence below for support.",
  nameItem: "Name the item that is missing to check it in full.",
  whichOne: "Give the full name or the sourceId of the one that is missing.",
  testAsMember:
    "Test as a user known to match the segment, and confirm the widget shows for that user.",
  askPlayerVersion:
    "Tell me the Apty Client's version shown on chrome://extensions, or let the Agent read it with the button below.",
  openAppPage:
    "Open the application page where the widget is missing in this tab, then ask again.",
  comparePatterns:
    "Compare the URL patterns of the environments that match this page in Admin; make the one that should not win more specific.",
  askRegexFlag:
    "Ask whether this tenant has the regex URL feature flags on (urlRegex for the application, regExpUrl for the environment; both are off by default): they decide which environment this page gets, and the files cannot tell.",
  removalTest:
    "Disable or remove Apty and repeat the exact flow: if the same 404s still occur, they are not Apty's.",
  readConsoleText:
    "Read the exact CSP text in the Console: a nonce means a player version with nonce support, a plain block means whitelisting.",
  openItems: "Then check the open items, which the files cannot decide.",
  sendSupport:
    "Send support the Apty version, the environment name, the sourceId, a screenshot of the open widget and the trimmed entry with its request URL and status.",
  runInConsole:
    "Run the item's jQuery or custom-script selector in the Console on this page and see whether it returns the intended element.",
  openItemPage:
    "Open the page where the content should show in this tab, then ask again.",
  reloadAndRetest:
    "Reload the page and ask again: a selector holding a generated value often stops matching after a reload.",
  playWorkflow:
    "Play the workflow once in this tab, so the Apty Client loads its steps, then ask again.",
  nameStep:
    'Name the step that fails ("step 3"), with the page where it fails open in this tab.',
  checkTiming:
    "Check that the element is there when the content runs (the player looks for it again after each change of the page), and that the item is published here and its segment matches.",
  checkStepTiming:
    "Check that the element is on the page when the step starts: the player looks for it once a second for the step's wait, then skips an optional step and shows any other as broken.",
  askDapty:
    "Open the widget's Ask Dapty chat on the page in this tab, ask the question again, then check again.",
  checkKb:
    "Check what this application's AI knowledge holds in Admin (documents and connected repositories), and whether it covers the question.",
  clickAsUser:
    "Ask Dapty again as the user, on the page where the item's visibility rule should pass, and click the suggestion.",
  checkVisibilityRule:
    "Open the page where the visibility rule should pass and ask again; the open row names the condition that was not decided.",
  checkStartStep:
    "Open the page where the workflow should start and ask again; the start-step row names the entry-point rule that was not decided.",
  checkAutoTrigger:
    "Open the page where the workflow should start by itself and ask again; the auto-trigger row names what was not decided.",
  checkOpenRows:
    "Look at the rows marked \u201c?\u201d below; each names what decides it.",
  checkEnvironmentId:
    "Check the Environment ID against the application's environments in Admin, then run the checks again.",
  afterPublish:
    "After publishing it to this environment, reload the problem page and check again.",
};

const NOT_CHECKED_TEXT: Record<NotChecked, string> = {
  membership: "whether this user matches a segment's rule",
  "runtime-rules": "the visibility, later and recurrence rules",
  "widget-css": "whether the page's CSS hides the widget container",
  "extension-page-console":
    "what Apty logs in the page in Extension mode, which runs where the agent cannot read",
  cors: "CORS blocks, which the browser does not report to the page",
  "element-timing":
    "whether the element is on the page at the moment the content runs",
  "closed-shadow-roots":
    "elements inside closed shadow roots, which neither Apty nor the agent can open",
  "screen-token":
    "whether the screen on display has the screen token an element was captured with, which the application's own script computes",
  canvas: "content drawn on a canvas, which has no elements to select",
  "kb-contents":
    "what the indexed documents say, which only ai-service can search",
  "suggestion-ids":
    "the suggestions' ids, which the chat panel does not show, so they were matched by name",
  "player-filters-4x":
    "the 4.x player's own filters: widget sign-in, a flow's schedule and tags, a widget hidden when it has no content, and frames other than the top window",
};

function subjectLine(result: DiagnosisResult): string {
  const { subject } = result;
  if (subject.kind === "widget") return "Widget visibility check";
  if (subject.kind === "logs") return "Logs and errors check";
  if (result.packId === "page-readiness") return "Page selection check";
  if (result.packId === "dapty-conversation") return "Ask Dapty chat check";
  if (result.packId === "element-not-found") {
    return `Selector check of ${subject.kind}${subject.query ? ` ${JSON.stringify(subject.query)}` : ""}`;
  }
  const language = subject.language
    ? ` for ${languageName(subject.language)} users`
    : "";
  return `Visibility check of ${subject.kind}${subject.query ? ` ${JSON.stringify(subject.query)}` : "s"}${language}`;
}

/** Where a check read its files: the live Apty Client, or a HAR file the SE picked. */
export type EvidenceSource = "client" | "har";

const DAPTY_CHAT_FROM = {
  client: "the Apty Client's record of the chat",
  har: "the HAR file's chat calls",
  page: "the page's chat calls",
  cdn: "the stored chat on Apty's content CDN",
  "widget-dom": "the widget's chat panel",
} as const;

const CDN_FILES = "the content files on Apty's content CDN";

function readFrom(result: DiagnosisResult, source: EvidenceSource): string {
  if (result.packId === "page-readiness")
    return "DOM Health's audit of the page";
  if (result.dapty) {
    const files =
      result.dapty.source === "har"
        ? "Apty files"
        : result.filesFromCdn
          ? CDN_FILES
          : "the Apty Client's files";
    return `${DAPTY_CHAT_FROM[result.dapty.source]} and ${files}`;
  }
  if (source === "har") return "the HAR file's Apty files";
  if (result.filesFromCapture) {
    return "the Apty files in the page's network capture";
  }
  if (result.filesFromReplay) {
    return "the published content files, fetched by the Agent for the IDs given for this case";
  }
  return result.filesFromCdn ? CDN_FILES : "the Apty Client's files";
}

function kindLabel({ subject: { kind } }: DiagnosisResult): string {
  return kind in KINDS ? KINDS[kind as ContentKind].label : "item";
}

function namedAsText(result: DiagnosisResult): string {
  const { typed, name, nearest } = result.namedAs ?? { typed: "", name: "" };
  return `No ${kindLabel(result)} is named “${typed}”: this checks “${name}”, ${nearest ? "the nearest published name" : "the only one whose name contains it"}.`;
}

function asSaid(
  result: DiagnosisResult,
  route: Extract<Route, { kind: ContentKind }>,
): DiagnosisResult {
  const named = withNamedAs(
    result,
    route.typed,
    route.onlyOne ? route.query : undefined,
  );
  return route.saidKind ? { ...named, saidKind: route.saidKind } : named;
}

/** What the session keeps of a check, for the model to read on later turns. */
export function transcriptOf(
  result: DiagnosisResult,
  source: EvidenceSource = "client",
): string {
  const { verdict } = result;
  const lines = [
    `${subjectLine(result)} from ${readFrom(result, source)} (${result.cardPageId ? `KB card ${result.cardPageId}; ` : ""}${result.verifiedOn}).`,
    `Result: ${verdict.status.replace(/_/g, " ")}. ${verdict.headline}`,
    ...(result.namedAs ? [namedAsText(result)] : []),
    ...(result.saidKind
      ? [
          `No ${KINDS[result.saidKind].label} has this name: it is a ${kindLabel(result)}, and this checks it.`,
        ]
      : []),
    ...(result.onlyOne
      ? [
          `This checks “${result.onlyOne}”, the only published ${kindLabel(result)}.`,
        ]
      : []),
    ...(result.dapty?.lastQuestion
      ? [
          `The user's last question to Dapty: ${JSON.stringify(result.dapty.lastQuestion)}`,
        ]
      : []),
    ...verdict.causes.map(
      (c) =>
        `- ${c.ruleId}: ${c.summary} Fix: ${c.fix}${c.cardPageId ? ` (card ${c.cardPageId})` : ""}`,
    ),
    ...(result.dapty?.suggestions.map(
      (r) =>
        `- Suggested ${JSON.stringify(r.name)}: ${r.status}${r.rule ? ` (visibility rule ${JSON.stringify(r.rule)})` : ""}${r.listHidden ? ", hidden from the widget's list" : ""}`,
    ) ?? []),
    ...result.gates
      .filter((g) => g.status === "unknown")
      .map((g) => `- Open: ${g.detail}`),
    ...(result.scan?.rows
      .filter((r) => r.blockers.length > 0)
      .slice(0, MAX_SCAN_ROWS_IN_TRANSCRIPT)
      .map((r) => `- ${r.name}: ${r.blockers.join(", ")}`) ?? []),
    ...(result.itemRules ? itemRulesText(result.itemRules) : []),
    ...(verdict.nextCheck
      ? [
          `Next: ${NEXT_CHECK_TEXT[verdict.nextCheck]}${verdict.stepWait ? ` The wait here is ${verdict.stepWait}.` : ""}`,
        ]
      : []),
    ...(result.notChecked.length > 0
      ? [
          `Not checked from the files: ${result.notChecked.map((n) => NOT_CHECKED_TEXT[n]).join("; ")}.`,
        ]
      : []),
  ];
  return lines.join("\n");
}

/** The URL of the tab the conversation is bound to; it is only matched here, never sent. */
export async function tabUrlOf(
  runContext: unknown,
): Promise<string | undefined> {
  const tabId = (runContext as { tabId?: unknown } | undefined)?.tabId;
  if (typeof tabId !== "number" || typeof chrome === "undefined") {
    return undefined;
  }
  try {
    return (await chrome.tabs.get(tabId)).url;
  } catch {
    return undefined;
  }
}

/** Where the packs read the user's page: its URL, its console, its frames and its DOM Health. */
export interface PageSources {
  pageUrl: () => Promise<string | undefined>;
  pageConsole: () => Promise<LogEvidence["page"]>;
  probeElement: Probe;
  domHealth: () => Promise<DomHealthAuditOutcome | undefined>;
  /** The Ask Dapty chat; by default as the Apty Client recorded it. */
  dapty?: (trace?: DaptyTrace) => Promise<DaptyEvidence>;
  /** The Ask Dapty check's content files; by default the Apty Client's. */
  daptyFiles?: (trace?: DaptyTrace) => Promise<ClientEvidence>;
  /** Whether the page's 5.x player is self-hosted, for the Ask Dapty check. */
  selfHosted?: () => Promise<boolean | undefined>;
  /** Every other check's content files; by default the Apty Client's. */
  files?: (names: readonly string[]) => Promise<ClientEvidence>;
  /** rule.json decided on the page, for the checks that read rules. */
  ruleResults?: (evidence: ClientEvidence) => Promise<ClientEvidence>;
  /** SE flow WP8: the affected user's own file, for the User history rows. */
  userFile?: () => Promise<LoadedFile | undefined>;
  /** How the start-step and stuck-step checks wait between looks; by default a real timer. */
  sleep?: (ms: number) => Promise<void>;
  /** Ends the stuck-step check's watch early, as when the case is closed. */
  watchSignal?: AbortSignal;
}

/** A route the chat or `run_diagnosis` can run: the router's, or the Ask Dapty check. */
export type CheckRoute = Route | { packId: "dapty-conversation" };

/** The Client's files for the selector check, with a workflow's own steps file when the Client has loaded it. */
async function elementEvidence(
  load: (names: readonly string[]) => Promise<ClientEvidence>,
  kind: Extract<Route, { packId: "element-not-found" }>["kind"],
  query: string | undefined,
): Promise<ClientEvidence> {
  const evidence = await load(elementFilesFor(kind));
  if (kind !== "workflow" || !query) return evidence;
  // The Client names the steps file it loaded; the Agent's own read asks
  // for the one the player reads, by the workflow's sourceId (SE flow WP8).
  const [item, ...others] = resolveItems(
    records(jsonOf(evidence, KINDS.workflow.file)),
    query,
  );
  const ownName =
    !looks4x(evidence) && item && others.length === 0
      ? stepsFileName5x(item)
      : undefined;
  const stepFile = stepFileFor(evidence, query) ?? ownName;
  if (!stepFile) return evidence;
  const steps = await load([stepFile]);
  return {
    ...evidence,
    observedNames: [
      ...new Set([...evidence.observedNames, ...steps.observedNames]),
    ],
    files: { ...evidence.files, ...steps.files },
  };
}

/** What the files tell of the tenant's Apty version, kept for the KB searches on this site (K12). */
async function noteVersion(
  evidence: ClientEvidence,
  pageUrl: () => Promise<string | undefined>,
): Promise<void> {
  rememberKbVersion(
    siteHostOf(await pageUrl()),
    playerVersionOf(evidence),
    "evidence",
  );
}

/**
 * A source's 4.x files, asked for only once its calls show a 4.x tenant
 * (KB-RAG K14), so a 5.x tenant's read never asks for a 4.x name.
 */
async function withFiles4x(
  load: (names: readonly string[]) => Promise<ClientEvidence>,
  evidence: ClientEvidence,
  names: readonly string[],
): Promise<ClientEvidence> {
  if (!looks4x(evidence)) return evidence;
  const more = await load(names);
  return { ...evidence, files: { ...evidence.files, ...more.files } };
}

/**
 * The content check's files: the 5.x ones, then the 4.x ones (KB-RAG K14),
 * and for a 4.x flow named in the question, that flow's steps file.
 */
const LOAD_FILES_5X = ["application-locales.json", "theme.json"];

async function contentEvidence(
  load: (names: readonly string[]) => Promise<ClientEvidence>,
  kind: ContentKind,
  query: string | undefined,
): Promise<ClientEvidence> {
  const evidence = await withFiles4x(
    load,
    await load(filesFor(kind)),
    CONTENT_FILES_4X,
  );
  if (!looks4x(evidence)) {
    if (!evidence.connection.ok) return evidence;
    // SE flow WP8: the application's languages and themes, which can stop the 5.x player.
    const more = await load(
      kind === "workflow" ? [...LOAD_FILES_5X, "labels.json"] : LOAD_FILES_5X,
    );
    const read = { ...evidence, files: { ...evidence.files, ...more.files } };
    const roots = rootFiles5x(read);
    if (roots.length === 0) return read;
    const root = await load(roots);
    return { ...read, files: { ...read.files, ...root.files } };
  }
  if (kind !== "workflow" || !query) return evidence;
  const flows = records(jsonOf(evidence, "flow.json"));
  const wanted = query.trim().toLowerCase();
  const flow =
    flows.find((f) => String(f.id) === query.trim()) ??
    flows.find((f) =>
      flowNames(f).some((n) => n.trim().toLowerCase() === wanted),
    );
  if (!flow) return evidence;
  const steps = await load([flowStepsFile(String(flow.id))]);
  return { ...evidence, files: { ...evidence.files, ...steps.files } };
}

/**
 * For a 5.x workflow that does not open (S-LAUNCH), its steps file
 * `workflow-{id}.json` too (SE flow WP8), and for a question about its
 * rules, as its entry-point rules are there: other symptoms do not need it.
 */
async function withSteps5x(
  load: (names: readonly string[]) => Promise<ClientEvidence>,
  evidence: ClientEvidence,
  route: Extract<Route, { packId: "content-not-visible" }>,
): Promise<ClientEvidence> {
  const launch = route.symptom === "S-LAUNCH";
  const rules = route.rules === true && route.kind === "workflow";
  if ((!launch && !rules) || !route.query || looks4x(evidence)) {
    return evidence;
  }
  const [item, ...others] = resolveItems(
    records(jsonOf(evidence, KINDS.workflow.file)),
    route.query,
  );
  const name = item && others.length === 0 ? stepsFileName5x(item) : undefined;
  if (!name) return evidence;
  const steps = await load(launch ? [name, "launcher.json"] : [name]);
  // The element check finds the steps file by its observed name (A-5).
  return {
    ...evidence,
    observedNames: [
      ...new Set([...evidence.observedNames, ...steps.observedNames]),
    ],
    files: { ...evidence.files, ...steps.files },
  };
}

/** The gates that read Apty's content files, as opposed to the page, the console or the chat. */
const FILE_GATES: ReadonlySet<GateId> = new Set<GateId>([
  "data",
  "version",
  "environment",
  "published",
  "flags",
  "segments",
  "segment-consistency",
  "widget-audience",
  "visibility-rule",
  "language",
  "environment-match",
  "restriction",
  "lookup",
]);

const sourceOf = (evidence: ClientEvidence): FileSource =>
  evidence.fromCdn ? "agent" : evidence.fromCapture ? "capture" : "client";

/**
 * The result, saying where its files came from: each content-file gate
 * names its source, and the result says when they came from Apty's content
 * CDN (the IDs pinned for the case, or the page's) or the page's capture.
 */
const fromCdn = (
  result: DiagnosisResult,
  evidence: ClientEvidence,
): DiagnosisResult => {
  const source = sourceOf(evidence);
  const gates = result.gates.map((gate) =>
    FILE_GATES.has(gate.id) ? { ...gate, source } : gate,
  );
  return {
    ...result,
    gates,
    ...(evidence.fromCdn ? { filesFromCdn: true } : {}),
    ...(evidence.fromReplay ? { filesFromReplay: true } : {}),
    ...(!evidence.fromCdn && evidence.fromCapture
      ? { filesFromCapture: true }
      : {}),
  };
};

/**
 * Runs the routed pack on the Client's files, logs and calls, and the page.
 * With a trace, the Ask Dapty result also carries how each source was read
 * (`daptyEvidence`), for the card's evidence bundle.
 */
export function runPack(
  route: CheckRoute,
  clientExtensionId: string | undefined,
  sources: PageSources,
  trace?: DaptyTrace,
): Promise<DiagnosisResult> {
  let playerRelease: string | undefined;
  const { files } = sources;
  const read = files
    ? async (names: readonly string[]) => {
        const evidence = await files(names);
        playerRelease ??= evidence.playerRelease;
        return evidence;
      }
    : undefined;
  return withPolicyPauses(
    checkPack(
      route,
      clientExtensionId,
      read ? { ...sources, files: read } : sources,
      trace,
    ).then((result) => (playerRelease ? { ...result, playerRelease } : result)),
  );
}

async function checkPack(
  route: CheckRoute,
  clientExtensionId: string | undefined,
  {
    pageUrl,
    pageConsole,
    probeElement,
    domHealth,
    dapty,
    daptyFiles,
    selfHosted,
    files,
    ruleResults,
    userFile,
    sleep,
    watchSignal,
  }: PageSources,
  trace?: DaptyTrace,
): Promise<DiagnosisResult> {
  const load =
    files ?? ((names) => loadClientEvidence(clientExtensionId, names));
  if (route.packId === "dapty-conversation") {
    const [chat, evidence, page, hosted] = await Promise.all([
      dapty ? dapty(trace) : loadDaptyFromClient(clientExtensionId, trace),
      daptyFiles ? daptyFiles(trace) : load(DAPTY_FILES),
      pageUrl(),
      selfHosted?.().catch(() => undefined),
    ]);
    const result = fromCdn(
      diagnoseDaptyConversation(chat, evidence, page, {
        ...(hosted ? { selfHosted: true } : {}),
      }),
      evidence,
    );
    return trace
      ? { ...result, daptyEvidence: summarizeDaptyTrace(trace, chat, evidence) }
      : result;
  }
  if (route.packId === "page-readiness") {
    return diagnosePageReadiness(await domHealth());
  }
  if (route.packId === "element-not-found") {
    const evidence = await elementEvidence(load, route.kind, route.query);
    await noteVersion(evidence, pageUrl);
    const result = await diagnoseElementNotFound(
      evidence,
      {
        kind: route.kind,
        ...(route.query ? { query: route.query } : {}),
        ...(route.step ? { step: route.step } : {}),
        ...(route.capture ? { capture: true } : {}),
      },
      probeElement,
    );
    const watched =
      route.kind === "workflow" && !looks4x(evidence)
        ? await withStepWatch5x(
            result,
            evidence,
            route.query,
            route.step,
            probeElement,
            {
              ...(sleep ? { sleep } : {}),
              ...(watchSignal ? { signal: watchSignal } : {}),
            },
          )
        : result;
    // SE flow WP8: how a 5.x workflow step plays (S-STEP).
    const played =
      route.kind === "workflow" && !looks4x(evidence)
        ? withStepPlay5x(watched, evidence, route.query, route.step)
        : watched;
    const paged =
      route.kind === "workflow" && !looks4x(evidence) && (route.step ?? 1) === 1
        ? await withStepPages5x(
            played,
            ruleResults ? await ruleResults(evidence) : evidence,
            route.query,
            probeElement,
          )
        : played;
    return fromCdn(asSaid(paged, route), evidence);
  }
  if (route.packId === "logs-and-errors") {
    const evidence = await loadLogEvidence(clientExtensionId, pageConsole);
    const { version } = tabVersionOf(await pageUrl());
    return diagnoseLogsAndErrors(
      { ...evidence, ...(version === "unknown" ? {} : { version }) },
      route.about404,
    );
  }
  if (route.packId === "widget-not-visible") {
    const evidence = await withFiles4x(load, await load(WIDGET_FILES), [
      ...WIDGET_FILES_4X,
    ]);
    await noteVersion(evidence, pageUrl);
    const page = await pageUrl();
    const ruled = ruleResults ? await ruleResults(evidence) : evidence;
    return fromCdn(
      diagnoseWidgetNotVisible(await withRegexOutcomes(ruled, page), page),
      evidence,
    );
  }
  const read = await withSteps5x(
    load,
    await contentEvidence(load, route.kind, route.query),
    route,
  );
  await noteVersion(read, pageUrl);
  const ruledOnly = ruleResults ? await ruleResults(read) : read;
  const ruled = looks4x(ruledOnly)
    ? ruledOnly
    : await withIgnoreDomRegex(
        restrictionPatterns5x(ruledOnly).length > 0
          ? await withRegexOutcomes(ruledOnly, await pageUrl())
          : ruledOnly,
      );
  const user =
    route.symptom === "S-AUTO" && !looks4x(ruled)
      ? await userFile?.().catch(() => undefined)
      : undefined;
  const evidence = user
    ? { ...ruled, files: { ...ruled.files, [user.name]: user } }
    : ruled;
  const checked = withRestriction(
    diagnoseContentNotVisible(
      evidence,
      route.kind,
      route.query,
      route.language,
      {
        ...(route.symptom ? { symptom: route.symptom } : {}),
        ...(route.permalink ? { permalink: route.permalink } : {}),
        ...(route.onboarding ? { onboarding: true } : {}),
      },
    ),
    evidence,
  );
  const ruled4x =
    route.rules && route.query && looks4x(evidence)
      ? await withFiles4x(load, evidence, [FILES_4X[route.kind].file])
      : evidence;
  const itemRules =
    route.rules && route.query
      ? itemRulesOf(ruled4x, route.kind, route.query)
      : undefined;
  const withRules = itemRules
    ? route.rulesOnly
      ? { ...rulesAnswer(checked), itemRules }
      : { ...checked, itemRules }
    : checked;
  // A-5: "nothing happens" is most often a start-step element the player cannot find.
  const launched =
    route.symptom === "S-LAUNCH" && !looks4x(evidence)
      ? await withStartStepElement5x(
          withRules,
          evidence,
          route.query,
          probeElement,
          { retryDelaysMs: START_STEP_RETRY_MS, ...(sleep ? { sleep } : {}) },
        )
      : withRules;
  const paged =
    route.symptom === "S-LAUNCH" && !looks4x(evidence)
      ? await withStepPages5x(launched, evidence, route.query, probeElement)
      : launched;
  return fromCdn(asSaid(paged, route), evidence);
}

/**
 * A question about an item's rules reports no problem: the case keeps its
 * rows and any issue, but lists no possible causes to check.
 */
function withoutLeads(caseRun: CaseRunResult): CaseRunResult {
  if (caseRun.candidates.length === 0) return caseRun;
  const status = caseRun.status === "candidates" ? "clear" : caseRun.status;
  return {
    ...caseRun,
    candidates: [],
    status,
    headline: CASE_HEADLINES[status],
  };
}

/** What shows an item too much: with REL5-01 a rule an old Client wrongly finds true, with REL4-02 segments it stopped checking. */
const isExcess = (ruleId: string) =>
  ruleId.startsWith("OVR-") || ruleId === "REL5-01" || ruleId === "REL4-02";
/** The rows that say no published item has the name. */
const NOT_PUBLISHED = /^CNV-02$|^FL4-F4-01$|-D-42$/;

/**
 * What stops an item cannot be why there is too much of it: only the
 * excess findings answer, or that no published item has the name. A
 * script's own errors stay, after them.
 */
function onlyExcess(caseRun: CaseRunResult, excess: Excess): CaseRunResult {
  const keep = <T extends { ruleId: string }>(causes: readonly T[]): T[] => [
    ...causes.filter((c) => isExcess(c.ruleId) || NOT_PUBLISHED.test(c.ruleId)),
    ...(excess === "script" ? causes.filter((c) => !isExcess(c.ruleId)) : []),
  ];
  const issues = keep(caseRun.issues);
  const candidates = keep(caseRun.candidates);
  const status =
    caseRun.status === "no_data"
      ? caseRun.status
      : issues.length > 0
        ? "issues"
        : candidates.length > 0
          ? "candidates"
          : "clear";
  return {
    ...caseRun,
    issues,
    candidates,
    status,
    headline:
      status === caseRun.status ? caseRun.headline : CASE_HEADLINES[status],
  };
}

function withoutOwnCauses(
  settled: { result: DiagnosisResult; transcript: string },
  excess: Excess,
): { result: DiagnosisResult; transcript: string } {
  const { result } = settled;
  const shown = {
    ...result,
    excess:
      excess === "often" || excess === "script" ? excess : ("shown" as const),
  };
  const published = !result.gates.some(
    (g) => g.id === "published" && g.status === "fail",
  );
  if (result.verdict.causes.length === 0 || !published) {
    return { ...settled, result: shown };
  }
  const { nextCheck: _nextCheck, ...verdict } = result.verdict;
  const cleared: DiagnosisResult = {
    ...shown,
    verdict: {
      ...verdict,
      status: "no_cause_in_data",
      headline: "Nothing stops it; see what makes it show or start.",
      causes: [],
    },
  };
  return { result: cleared, transcript: transcriptOf(cleared) };
}

/** "What are its rules?" asks for the rules, not for a support case about a failure. */
function rulesAnswer(result: DiagnosisResult): DiagnosisResult {
  const { nextCheck, ...verdict } = result.verdict;
  return {
    ...result,
    rulesAsked: true,
    verdict: nextCheck === "sendSupport" ? verdict : result.verdict,
  };
}

/** Looks again over 5 s, the wait a player before 5.2.4 gives a step's element before calling it broken. */
const START_STEP_RETRY_MS = [1000, 2000, 2000];

/** A page a 5.x restriction pattern matches shows no Apty content at all (WNV-10). */
function withRestriction(
  result: DiagnosisResult,
  evidence: ClientEvidence,
): DiagnosisResult {
  if (result.gates.some((g) => g.id === "restriction" && g.status === "fail")) {
    return result;
  }
  const step = restrictionStep(evidence);
  if (!step?.cause) return result;
  return {
    ...result,
    gates: [...result.gates, step.gate],
    verdict: {
      ...result.verdict,
      status: "cause_found",
      headline: step.cause.summary,
      causes: [step.cause, ...result.verdict.causes],
    },
  };
}

function paramsOf(route: CheckRoute) {
  if (route.packId === "dapty-conversation") return { kind: "dapty" };
  if (route.packId === "widget-not-visible") return { kind: "widget" };
  if (route.packId === "page-readiness") return { kind: "page" };
  if (route.packId === "element-not-found") {
    return {
      kind: route.kind,
      problem: "element-not-found",
      ...(route.query ? { name: route.query } : {}),
      ...(route.step ? { step: route.step } : {}),
    };
  }
  if (route.packId === "logs-and-errors") {
    return { kind: "logs", ...(route.about404 ? { about404: true } : {}) };
  }
  return {
    kind: route.kind,
    ...(route.query ? { name: route.query } : {}),
    ...(route.language ? { language: route.language } : {}),
  };
}

/** Where the responder reads the Client's ID and, for the conversation's tab, each page source. */
export interface ResponderSources {
  clientExtensionId: () => Promise<string | undefined>;
  pageUrlOf: (runContext: unknown) => Promise<string | undefined>;
  pageConsoleOf: (runContext: unknown) => Promise<LogEvidence["page"]>;
  elementProbeOf: (runContext: unknown) => Probe;
  domHealthOf: (
    runContext: unknown,
  ) => Promise<DomHealthAuditOutcome | undefined>;
  /** The Ask Dapty chat for the conversation's tab; undefined reads the Apty Client's record. */
  daptyOf?: (
    runContext: unknown,
    clientExtensionId: string | undefined,
    trace?: DaptyTrace,
  ) => Promise<DaptyEvidence>;
  /** Its content files; undefined reads the Apty Client's. */
  daptyFilesOf?: (
    runContext: unknown,
    clientExtensionId: string | undefined,
    trace?: DaptyTrace,
  ) => Promise<ClientEvidence>;
  /** K27, F7: the file names the Apty Client observed for the conversation, or undefined while none answers. */
  observedNamesOf?: (
    runContext: unknown,
  ) => Promise<readonly string[] | undefined>;
  /** Every other check's content files for the tab; undefined reads the Apty Client's. */
  filesOf?: (
    runContext: unknown,
    clientExtensionId: string | undefined,
    names: readonly string[],
    options?: { fresh?: boolean },
  ) => Promise<ClientEvidence>;
  /** WP17 C-2, C-5: when the tab's page loaded, and whether it holds the external user ID app-data names. */
  page5xOf?: (runContext: unknown) => Promise<{
    mode?: "extension" | "injected";
    loadedAt?: number;
    pageUser?: "found" | "absent";
    augmentation?: PageFacts5x["augmentation"];
    widgetPresent?: boolean;
    selfHosted?: boolean;
    configHosts?: PageFacts5x["configHosts"];
    /** A5-04, G5-13: the Later key's ids and `<html lang>`. */
    later?: readonly string[] | "unknown";
    htmlLang?: string;
    /** A5-07: the Apty dialogs whose markers are on the page. */
    openDialogs?: readonly OpenDialog[];
    builtIns?: PageFacts5x["builtIns"];
    csp?: PageFacts5x["csp"];
    injectedUrls?: PageFacts5x["injectedUrls"];
    routeMoved?: PageFacts5x["routeMoved"];
    frameUrls?: string[];
    players?: PageFacts5x["players"];
  }>;
  /** SE flow WP8: the affected user's `users/{userId}.json`, read for a workflow that does not start by itself. */
  userFileOf?: (runContext: unknown) => Promise<LoadedFile | undefined>;
  /** SE flow WP7: stream the live checklist's rows while a check runs (the chat); off, the answer comes settled. */
  streamRows?: boolean;
  /** SE flow WP6: what a workflow or widget symptom needs before its checks run; absent runs them at once. */
  intakeOf?: (
    runContext: unknown,
    request: {
      message: string;
      symptoms: readonly SymptomId[];
      given?: IntakeIds;
      recheck?: boolean;
    },
  ) => Promise<Intake>;
  /** SE flow WP10: the 4.x facts the case's rows read from the tab (storage keys, language, base tag, step elements). */
  page4xOf?: (
    runContext: unknown,
    request: Page4xRequest,
  ) => Promise<Page4xRead | undefined>;
  /** SE flow WP12: Ask AI anyway's model slots (A, then B); absent, the question gets "Not enough evidence". */
  askAiSlotsOf?: () => Promise<readonly AskAiSlot[]>;
  /** SE flow WP11: Ask Dapty's outcome for a workflow case; `not_set_up` without a KB tenant. */
  askDaptyOf?: (
    version: AptyVersion,
    question: string,
    signal?: AbortSignal,
    options?: { retry?: boolean },
  ) => Promise<AskDaptyOutcome>;
  /** SCR-08: the scripts' element lookups, counted on the tab's top frame. */
  scriptLookupsOf?: (
    runContext: unknown,
    refs: SelectorRef[],
  ) => Promise<ScriptLookups | undefined>;
  /** SCR-09: the scripts' window paths and storage keys, looked for on the tab's top frame. */
  worldReadsOf?: (
    runContext: unknown,
    request: WorldReadRequest,
  ) => Promise<WorldReads | undefined>;
  /** SCR-22/5x: the state of the page's `iframe#aptyFrame`. */
  salesforceFrameOf?: (
    runContext: unknown,
  ) => Promise<SalesforceFrame | undefined>;
  /** S-LAYER: Apty's boxes on the page and what lies over them. */
  layersOf?: (
    runContext: unknown,
    version: AptyVersion,
  ) => Promise<Layers | undefined>;
  /** A-10: another application's list file, read with the case's pinned context; undefined when it cannot be. */
  otherListOf?: (
    runContext: unknown,
    applicationId: string,
    environmentId: string,
    file: string,
  ) => Promise<unknown>;
  /** Whether ask-first is on (the SE's setting, locked by the policy's `aptyAskFirst`). */
  askFirstOf?: () => Promise<boolean>;
  /** rule.json decided on the tab's page (SE flow WP5); the evidence unchanged when the page cannot be read. */
  ruleResultsOf?: (
    runContext: unknown,
    evidence: ClientEvidence,
    pageUrl: string | undefined,
  ) => Promise<ClientEvidence>;
  sleep?: (ms: number) => Promise<void>;
}

const askDaptyOnce = createAskDaptyAsker();

const DEFAULT_SOURCES: ResponderSources = {
  clientExtensionId: async () =>
    (await getAptyIntegrationConfig()).clientExtensionId,
  pageUrlOf: tabUrlOf,
  pageConsoleOf: async () => undefined,
  elementProbeOf: tabElementProbeOf,
  domHealthOf: async () => undefined,
  daptyOf: readDaptyForTab,
  daptyFilesOf: readDaptyFilesForTab,
  filesOf: readAptyFilesForTab,
  otherListOf: readOtherApplicationList,
  page5xOf: (runContext) =>
    pageFacts5xOnTab(conversationOf(runContext), tabOf(runContext)),
  userFileOf: (runContext) =>
    readUserFile(conversationOf(runContext), tabOf(runContext)),
  intakeOf: (runContext, request) =>
    caseIntake({
      conversationId: conversationOf(runContext),
      tabId: tabOf(runContext),
      ...request,
    }),
  ruleResultsOf: (runContext, evidence, pageUrl) =>
    withRuleResults(evidence, tabOf(runContext), pageUrl),
  askFirstOf: async () => (await loadSettings()).askFirst === true,
  page4xOf: (runContext, request) =>
    readPage4xOnTab(tabOf(runContext), request),
  scriptLookupsOf: (runContext, refs) =>
    scriptLookupsOnTab(tabOf(runContext), refs),
  worldReadsOf: (runContext, request) =>
    worldReadsOnTab(tabOf(runContext), request),
  salesforceFrameOf: (runContext) => salesforceFrameOnTab(tabOf(runContext)),
  layersOf: (runContext, version) => layersOnTab(tabOf(runContext), version),
  askDaptyOf: async (version, question, signal, options) => {
    const state = await loadOrgPolicy();
    // Owner U-2: always the built-in KB; an invalid policy calls nothing.
    return state.kind === "invalid"
      ? { kind: "not_set_up", reason: "off" }
      : askDaptyOnce(
          await askDaptyKbOf(state),
          version,
          question,
          signal,
          options,
        );
  },
  observedNamesOf: async (runContext) => {
    const id = (runContext as { conversationId?: unknown } | undefined)
      ?.conversationId;
    const listed = await listObservedResources(
      typeof id === "string" ? id : undefined,
    );
    return listed.connected
      ? listed.resources.map((resource) => resource.resourceName)
      : undefined;
  },
};

/** The tab's Apty version and what decided it (KB-RAG K12, K25 A2). */
function tabVersionOf(url: string | undefined): {
  version: KbTabVersion;
  versionSource: TabVersionSource;
} {
  const host = siteHostOf(url);
  const version = kbVersionForHost(host);
  return {
    version,
    versionSource:
      version === "unknown"
        ? "unknown"
        : kbVersionSourceForHost(host) === "user"
          ? "user"
          : kbVersionSourceForHost(host) === "question"
            ? "question"
            : "files",
  };
}

/** K27, F4: the tab's site as a key, so an answer never holds the host. */
function siteKeyFor(url: string | undefined): string | undefined {
  const host = siteHostOf(url);
  return host ? siteKeyOf(host) : undefined;
}

/** Below every other source, the version whose content file the question names (KB-RAG K29, B3). */
function noteNamedFile(input: string, pageUrl: string | undefined): void {
  const named = namedFileVersion(input);
  if (named && kbVersionForHost(siteHostOf(pageUrl)) === "unknown") {
    rememberKbVersion(siteHostOf(pageUrl), named.version, "question");
  }
}

/**
 * A message no check pack claims: the model takes it. The tab's version is
 * learned on the way (from the Client's file names or a file the question
 * names), and a product question gets `KB_NO_CARD_INSTRUCTION` (K27, F2).
 */
async function modelRoute(
  input: string,
  sources: ResponderSources,
  runContext: unknown,
) {
  const pageUrl = await sources.pageUrlOf(runContext);
  await whenKbVersionsLoaded();
  touchKbVersion(siteHostOf(pageUrl));
  const observed = sources.observedNamesOf;
  if (observed) {
    await resolveKbVersionFromClient(siteHostOf(pageUrl), () =>
      observed(runContext),
    );
  }
  noteNamedFile(input, pageUrl);
  const decision: TurnDecision = {
    route: "model",
    ...tabVersionOf(pageUrl),
    ...(isBareHowTo(input) ? { howTo: true as const } : {}),
  };
  return looksLikeProductQuestion(input)
    ? { decision, modelInstruction: KB_NO_CARD_INSTRUCTION }
    : { decision };
}

function intakeVersionOf(intake: Intake): AptyVersion | undefined {
  const value = intake.fields.find((f) => f.field === "version")?.value;
  return value === "4.x" || value === "5.x" ? value : undefined;
}

/**
 * The chip's version for an intake card: the one the card holds, from the
 * page, the SE or the IDs' shape, else the tab's remembered one. A version
 * the page's config showed is kept for the site; one the SE named is not,
 * as it may be another tenant's.
 */
function intakeTabVersion(
  intake: Intake,
  pageUrl: string | undefined,
): { version: KbTabVersion; versionSource: TabVersionSource } {
  const field = intake.fields.find((f) => f.field === "version");
  const version = intakeVersionOf(intake);
  if (!version) return tabVersionOf(pageUrl);
  if (field?.from === "page") {
    rememberKbVersion(siteHostOf(pageUrl), version, "client");
    return { version, versionSource: "files" };
  }
  return { version, versionSource: "user" };
}

/** The content kind each version's own symptom checks, as the router routes it. */
const VERSION_SYMPTOM_KIND: Partial<Record<SymptomId, ContentKind>> = {
  "S-CHECKLIST": "checklist",
  "S-ONBOARD": "workflow",
};

/** The route of the symptom a version runs in place of the one asked. */
function routeForVersion(
  route: CheckRoute,
  symptoms: readonly SymptomId[],
): CheckRoute {
  const kind = symptoms
    .map((s) => VERSION_SYMPTOM_KIND[s])
    .find((k) => k !== undefined);
  if (route.packId !== "content-not-visible" || !kind) return route;
  return {
    packId: "content-not-visible",
    kind,
    ...(route.query ? { query: route.query } : {}),
  } as Route;
}

/**
 * Owner C15 step 4: the feature is not in this version. No check runs and
 * nothing is read; the answer names the closest feature as NOT VERIFIED.
 */
async function notInVersionAnswer(
  notes: readonly VersionNote[],
  route: CheckRoute,
  sources: ResponderSources,
  runContext: unknown,
) {
  const note = notes[0] as VersionNote;
  const text = notes.map(versionNoteText).join(" ");
  const query = "query" in route ? route.query : undefined;
  const result: DiagnosisResult = {
    packId: "content-not-visible",
    cardPageId: "",
    verifiedOn: "",
    aptyVersion: note.version,
    subject: { kind: "workflow", ...(query ? { query } : {}), matched: [] },
    gates: [],
    verdict: { status: "out_of_scope", headline: text, causes: [] },
    confidence: "unknown",
    files: [],
    notChecked: [],
    notInVersion: note,
  };
  await getRedactionMode();
  return {
    toolName: RUN_DIAGNOSIS,
    params: applyResultPrivacy(
      paramsOf(route),
      currentValuePolicy(),
    ) as ReturnType<typeof paramsOf>,
    result,
    transcript: `${text} No check ran.`,
    decision: {
      route: "check",
      ...tabVersionOf(await sources.pageUrlOf(runContext)),
      checkPackId: route.packId,
    } satisfies TurnDecision,
  };
}

/** @internal */
export const CASE_INTAKE = "case_intake";

/** The route's own symptom, for a check the SE asked for by button. */
function symptomOfRoute(route: Route): SymptomId | undefined {
  if (route.packId === "widget-not-visible") return "S-WIDGET";
  if (!("kind" in route) || route.kind !== "workflow") return undefined;
  return route.packId === "content-not-visible" ? "S-LIST" : "S-STEP";
}

/** Symptoms whose checks look the item up among the workflows. */
const WORKFLOW_ONLY: ReadonlySet<SymptomId> = new Set([
  "S-LIST",
  "S-LAUNCH",
  "S-AUTO",
  "S-STEP",
]);

const KIND_OF_SYMPTOM: ReadonlyMap<SymptomId, ContentKind> = new Map(
  (Object.keys(KINDS) as ContentKind[]).map((kind) => [
    symptomOfKind(kind),
    kind,
  ]),
);

/** The words may read as a workflow's ("the Owner help icon is floating"); once the item is known, its kind decides. */
function symptomsOfItem(
  symptoms: readonly SymptomId[],
  kind: ContentKind | undefined,
  /** The message without the item's name, which may hold another kind's word. */
  words: string,
): SymptomId[] {
  if (!kind || kind === "workflow") return [...symptoms];
  const own = symptomOfKind(kind);
  // "The tooltip/launcher": both kinds are named, so both are checked.
  const bothNamed = symptoms.includes(own);
  const others = (s: SymptomId) => {
    const named = KIND_OF_SYMPTOM.get(s);
    return (
      WORKFLOW_ONLY.has(s) ||
      (named !== undefined && !(bothNamed && saysKind(words, named))) ||
      (s === "S-ONBOARD" && kind !== "checklist")
    );
  };
  return [...new Set(symptoms.map((s) => (others(s) ? own : s)))];
}

/** The enabled symptoms the message reports; only these take the intake. */
function intakeSymptoms(
  input: string,
  route: CheckRoute,
  chosen?: ContentKind,
  grounded?: ContentKind,
  picked?: RouteId,
): SymptomId[] {
  if (route.packId === "dapty-conversation") return ["S-DAPTY"];
  if (picked) {
    return [...routeSpec(picked).symptoms(kindOfRoute(picked, chosen))];
  }
  const named = symptomsOfItem(
    checksFor(input, chosen).map((found) => found.symptom),
    grounded,
    withoutName(input, "query" in route ? route.query : undefined),
  ).filter((symptom) => ENABLED_SYMPTOMS.has(symptom));
  if (named.length > 0) return named;
  if (
    route.packId === "content-not-visible" &&
    route.kind === "workflow" &&
    route.query
  ) {
    const fallback = workflowFallbackSymptoms(input);
    if (fallback.length > 0) return fallback;
  }
  // The item is known and nothing said is a symptom: its full case.
  if (
    grounded === "workflow" &&
    route.packId === "content-not-visible" &&
    !hasSymptomWord(input) &&
    !asksAboutRules(input)
  ) {
    const wider = widerRoute(input, grounded, route.query ?? "");
    return wider.length > 0
      ? wider.map((found) => found.symptom)
      : ["S-LIST", "S-LAUNCH", "S-AUTO"];
  }
  const own = symptomOfRoute(route);
  if (own) return [own];
  const ofKind =
    grounded && route.packId === "content-not-visible"
      ? symptomOfKind(grounded)
      : undefined;
  return ofKind && ENABLED_SYMPTOMS.has(ofKind) ? [ofKind] : [];
}

/**
 * The card's text for the model and the case record: what is used and
 * what is asked. The user's ID is never written out (AUDIT-CORRECTIONS A8).
 */
function intakeTranscript(intake: Intake): string {
  const fields = intake.fields.map((field) => {
    const value =
      field.field === "userId" && field.value ? "(set)" : field.value;
    return `${field.field}: ${value ?? "-"}${field.from ? ` (${field.from})` : ""}`;
  });
  return [
    `Intake for ${intake.symptoms.join(", ")}; checks: ${intake.groups.join(", ")}.`,
    ...fields,
    intake.missing.length > 0 ? `Needs: ${intake.missing.join(", ")}.` : "",
    intake.confirmTenant
      ? "Asks to confirm a tenant other than the page's."
      : "",
    intake.problem ?? "",
    intake.askFirst ? "Waits for Run checks (ask-first mode)." : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/** A user ID read from the page is not shown: the card says it was found, and the SE may type another. */
function shownIntake(intake: Intake): Intake {
  return {
    ...intake,
    fields: intake.fields.map((field) =>
      field.field === "userId" && field.from === "page" && field.value
        ? { field: field.field, from: field.from }
        : field,
    ),
  };
}

async function intakeAnswer(
  input: string,
  intake: Intake,
  route: Route,
  sources: ResponderSources,
  runContext: unknown,
  chosen?: ContentKind,
  lookup?: { itemKind: ContentKind | "undecided"; findItem: true },
  picked?: Picked,
) {
  const pageUrl = await sources.pageUrlOf(runContext);
  await getRedactionMode();
  const policy = currentValuePolicy();
  // Owner 3b: the kind the SE chose, not the route a version maps it to.
  const kind = lookup
    ? lookup.itemKind === "undecided"
      ? undefined
      : lookup.itemKind
    : (chosen ?? ("kind" in route ? route.kind : undefined));
  const runCheck = {
    packId: picked ? ROUTE_PACK : route.packId,
    ...(picked
      ? {
          routeId: picked.routeId,
          ...(picked.item ? { item: picked.item } : {}),
        }
      : {}),
    ...(kind ? { kind } : {}),
    ...(lookup ? { findItem: true } : {}),
  };
  return {
    toolName: CASE_INTAKE,
    params: applyResultPrivacy(
      { symptoms: intake.symptoms, query: input.slice(0, 300) },
      policy,
    ) as { symptoms: SymptomId[]; query: string },
    result: {
      intake: lookup
        ? { ...shownIntake(intake), itemKind: lookup.itemKind }
        : shownIntake(intake),
      runCheck,
    },
    transcript: lookup
      ? `${intakeTranscript(intake)}\nItem: ${lookup.itemKind === "undecided" ? "Apty item (kind decided after Run checks)" : lookup.itemKind}. No content file was read.`
      : intakeTranscript(intake),
    decision: {
      route: "check",
      ...intakeTabVersion(intake, pageUrl),
      checkPackId: route.packId,
    } satisfies TurnDecision,
  };
}

/**
 * Owner 3b: the message names two kinds and no quoted item, so the intake
 * card asks which before any intake, item, user or content read; the
 * choice comes back as `runCheck.kind`.
 */
async function kindQuestionAnswer(
  input: string,
  kinds: ContentKind[],
  route: Route,
  sources: ResponderSources,
  runContext: unknown,
) {
  const pageUrl = await sources.pageUrlOf(runContext);
  await getRedactionMode();
  const policy = currentValuePolicy();
  const intake: Intake = {
    symptoms: [],
    groups: [],
    fields: [],
    missing: [],
    openPage: false,
    userCopyStep: false,
    askFirst: false,
    kindChoices: kinds,
    ready: false,
  };
  return {
    toolName: CASE_INTAKE,
    params: applyResultPrivacy(
      { symptoms: [], query: input.slice(0, 300) },
      policy,
    ) as { symptoms: SymptomId[]; query: string },
    result: { intake, runCheck: { packId: route.packId } },
    transcript: `Asks which kind of item it is: ${kinds.join(" or ")}. No file was read.`,
    decision: {
      route: "check",
      ...tabVersionOf(pageUrl),
      checkPackId: route.packId,
    } satisfies TurnDecision,
  };
}

const LOOKUP_CONTENT = "lookup_content";

/**
 * K27, E4: a lookup question ("is workflow X in segment Y") answered from
 * the content files, in a table, with no model call.
 */
async function lookupAnswer(
  input: string,
  lookup: LookupQuestion,
  sources: ResponderSources,
  runContext: unknown,
) {
  const pageUrl = await sources.pageUrlOf(runContext);
  if (lookup.kind === "fileMeaning" || lookup.kind === "whatToCopy") {
    noteNamedFile(input, pageUrl);
    const tab = tabVersionOf(pageUrl);
    const result = answerFileQuestion(
      lookup,
      tab.version === "4.x" || tab.version === "5.x" ? tab.version : "unknown",
    );
    return {
      toolName: LOOKUP_CONTENT,
      params: { question: lookup.kind },
      result,
      transcript: lookupTranscript(result),
      decision: { route: "file_fetch", ...tab } satisfies TurnDecision,
    };
  }
  const clientExtensionId = await sources.clientExtensionId();
  const filesOf = sources.filesOf as NonNullable<ResponderSources["filesOf"]>;
  const load = (names: readonly string[]) =>
    filesOf(runContext, clientExtensionId, names);
  const read = await contentEvidence(load, "workflow", undefined);
  // The item may be any kind: each kind's file, and the segments list them all.
  const evidence = read.connection.ok
    ? {
        ...read,
        files: {
          ...(
            await load(
              lookup.itemKind
                ? [
                    kindFiles(looks4x(read) ? "4.x" : "5.x", lookup.itemKind)
                      .file,
                  ]
                : looks4x(read)
                  ? NAME_FILES_4X
                  : NAME_FILES_5X,
            )
          ).files,
          ...read.files,
        },
      }
    : read;
  await noteVersion(evidence, async () => pageUrl);
  await getRedactionMode();
  const policy = currentValuePolicy();
  const result = answerLookup(lookup, evidence);
  const siteKey = siteKeyFor(pageUrl);
  return {
    toolName: LOOKUP_CONTENT,
    params: { question: lookup.kind },
    result: siteKey ? { ...result, siteKey } : result,
    transcript: applyResultPrivacy(lookupTranscript(result), policy) as string,
    decision: {
      route: "file_fetch",
      ...tabVersionOf(pageUrl),
    } satisfies TurnDecision,
  };
}

/**
 * The published items the message names, looked up in every kind's file on
 * either version (`named-item.ts`), or in `only`'s file. Its reads are the
 * pass's first; the check that follows gets each file from the case's cache
 * (`readingOncePerPass`).
 */
async function namedInContent(
  input: string,
  sources: ResponderSources,
  runContext: unknown,
  only?: ContentKind,
): Promise<NamedItem[] | undefined> {
  const read = await nameEvidence(sources, runContext, only);
  if (!read) return undefined;
  const items = itemsSaid(input, read.evidence, read.version, only);
  if (items.length > 0) return items;
  // A slip of the keyboard: one item is clearly the nearest.
  const slip = slipOf(closeItemsIn(input, read.evidence, read.version, only));
  return slip
    ? [{ kind: slip.kind, name: slip.name, id: slip.id, typed: slip.said }]
    : undefined;
}

/** The name files of every kind, or of `only`, on the version the tab runs. */
async function nameEvidence(
  sources: Pick<ResponderSources, "clientExtensionId" | "filesOf">,
  runContext: unknown,
  only?: ContentKind,
): Promise<{ evidence: ClientEvidence; version: Version } | undefined> {
  const filesOf = sources.filesOf;
  if (!filesOf) return undefined;
  const clientExtensionId = await sources.clientExtensionId();
  const load = (names: readonly string[]) =>
    filesOf(runContext, clientExtensionId, names);
  const fileOfKind = (version: Version) =>
    only ? [kindFiles(version, only).file] : undefined;
  const read = await load(fileOfKind("5.x") ?? NAME_FILES_5X).catch(
    () => undefined,
  );
  if (!read?.connection.ok) return undefined;
  const four = looks4x(read);
  const evidence = four
    ? await withFiles4x(load, read, fileOfKind("4.x") ?? NAME_FILES_4X).catch(
        () => undefined,
      )
    : read;
  return evidence ? { evidence, version: four ? "4.x" : "5.x" } : undefined;
}

/**
 * Each file is asked for once a pass, with the pass's own freshness; a file
 * asked for again in the same pass comes from the case's cache, so Re-check
 * reads every file fresh exactly once whichever step reads it first. When
 * the first read was made before the case was pinned, the case's own copy is
 * an earlier question's, maybe from before a publish: it is asked for with
 * the pass's freshness too.
 */
function readingOncePerPass(sources: ResponderSources): ResponderSources {
  const filesOf = sources.filesOf;
  if (!filesOf) return sources;
  const asked = new Set<string>();
  const inCase = new Set<string>();
  return {
    ...sources,
    filesOf: async (context, extensionId, names, options) => {
      const first = names.filter((name) => !asked.has(name));
      const again = names.filter((name) => asked.has(name));
      for (const name of first) asked.add(name);
      const readFirst = async (wanted: readonly string[]) => {
        const got = await (options
          ? filesOf(context, extensionId, wanted, options)
          : filesOf(context, extensionId, wanted));
        if (got.fromReplay) for (const name of wanted) inCase.add(name);
        return got;
      };
      if (again.length === 0) return readFirst(names);
      const held = await filesOf(context, extensionId, again, {
        fresh: false,
      });
      const cached =
        held.fromReplay && again.some((name) => !inCase.has(name))
          ? await readFirst(again)
          : held;
      if (first.length === 0) return cached;
      const read = await readFirst(first);
      const envId = read.envId ?? cached.envId;
      // One half alone may not tell the player's version, which the drops need.
      return withSchemaDrops({
        ...read,
        ...(envId ? { envId } : {}),
        files: { ...cached.files, ...read.files },
        observedNames: [
          ...new Set([...read.observedNames, ...cached.observedNames]),
        ],
      });
    },
  };
}

/**
 * What the first pass found by name for a question. The passes that repeat
 * it (a kind chosen, Run checks, Re-check) reuse it and read no file before
 * their intake pins the case's IDs and context.
 */
const namedItems = new Map<string, NamedItem[]>();
const NAMED_KEY = "\u0000";

function rememberNamed(
  conversation: string,
  question: string,
  items: NamedItem[],
): void {
  if (namedItems.size > 50) namedItems.clear();
  namedItems.set(`${conversation}${NAMED_KEY}${question}`, items);
}

/** A closed or cleared case takes its named items with it; they are only ever in memory. */
onCaseForgotten((conversationId) => {
  const prefix = `${conversationId ?? ""}${NAMED_KEY}`;
  for (const key of [...namedItems.keys()]) {
    if (key.startsWith(prefix)) namedItems.delete(key);
  }
});

/** @internal The questions whose named items a conversation holds, for tests. */
export function namedHeldFor(conversation: string): number {
  const prefix = `${conversation}${NAMED_KEY}`;
  return [...namedItems.keys()].filter((key) => key.startsWith(prefix)).length;
}

function namedBefore(
  conversation: string,
  question: string,
  kind: ContentKind,
): NamedItem[] | undefined {
  const items = namedItems
    .get(`${conversation}${NAMED_KEY}${question}`)
    ?.filter((item) => item.kind === kind);
  return items && items.length > 0 ? items : undefined;
}

/** What the picker or the classifier chose for a question. */
interface Picked {
  routeId: RouteId;
  kind?: ContentKind;
  item?: { name: string; id?: string };
}

/** Kept for Re-check, which sends the check's pack and the question's own words again. */
const pickedRoutes = new Map<string, Picked>();
onCaseForgotten((conversationId) => {
  const prefix = `${conversationId ?? ""}${NAMED_KEY}`;
  for (const key of [...pickedRoutes.keys()]) {
    if (key.startsWith(prefix)) pickedRoutes.delete(key);
  }
});

function pickedIn(
  conversation: string,
  question: string,
  request: RunCheckRequest | undefined,
): Picked | undefined {
  if (!request) return undefined;
  const key = `${conversation}${NAMED_KEY}${question.slice(0, 300)}`;
  if (request.packId !== ROUTE_PACK) {
    return request.fresh ? pickedRoutes.get(key) : undefined;
  }
  if (!isRouteId(request.routeId)) return undefined;
  const asked = isContentKind(request.kind) ? request.kind : undefined;
  const kind = kindOfRoute(request.routeId, asked);
  if (asked && !kind && routeSpec(request.routeId).pack !== "logs-and-errors") {
    return undefined;
  }
  const picked: Picked = {
    routeId: request.routeId,
    ...(kind ? { kind } : {}),
    ...(request.item ? { item: request.item } : {}),
  };
  if (pickedRoutes.size > 50) pickedRoutes.clear();
  pickedRoutes.set(key, picked);
  return picked;
}

const isContentKind = (value: unknown): value is ContentKind =>
  typeof value === "string" && Object.hasOwn(KINDS, value);

/** The picked route with its item; with none picked, a name the words give and nothing publishes is checked as typed. */
function pickedRoute(input: string, picked: Picked): Route {
  const [first] = routesFor(
    picked.routeId,
    picked.kind,
    picked.item?.name ?? namesGivenIn(input)[0],
    input,
  );
  return (first as SymptomRoute).route;
}

const shownHandoff = ({
  matchers: _matchers,
  platform: _platform,
  ...shown
}: Handoff) => shown;

const notCheckedNote = (handoff: Handoff): string =>
  [
    `Not checked here: ${handoff.title}. ${handoff.whyNotChecked}`,
    "To collect:",
    ...handoff.whatToCollect.map((line) => `- ${line}`),
    `Who can fix it: ${handoff.whoFixes}.`,
    handoff.kbPageIds.length > 0
      ? `KB pages: ${handoff.kbPageIds.join(", ")}.`
      : "",
  ]
    .filter(Boolean)
    .join("\n");

/**
 * What the Agent does not check, why, and what to collect: no check runs
 * and no file or page is read.
 */
async function handoffAnswer(
  handoff: Handoff,
  input: string,
  sources: ResponderSources,
  runContext: unknown,
) {
  await getRedactionMode();
  return {
    toolName: HANDOFF_TOOL,
    params: applyResultPrivacy(
      { topic: handoff.id, query: input.slice(0, 300) },
      currentValuePolicy(),
    ) as { topic: string; query: string },
    result: { handoff: shownHandoff(handoff) },
    transcript: notCheckedNote(handoff),
    decision: {
      route: "check",
      ...tabVersionOf(await sources.pageUrlOf(runContext)),
      checkPackId: HANDOFF_PACK,
    } satisfies TurnDecision,
  };
}

/** The answer with the advice for the part of the problem no page shows, below it. */
function withAlsoHandoffs<
  T extends { result: DiagnosisResult; transcript?: string },
>(settled: T, input: string): T {
  const beside = topicsBeside(input)
    .map((id) => handoffOf(id) as Handoff)
    .filter(
      (h) => h.version === "both" || settled.result.aptyVersion !== "4.x",
    );
  if (beside.length === 0) return settled;
  return {
    ...settled,
    result: { ...settled.result, alsoHandoffs: beside.map((h) => h.id) },
    ...(settled.transcript
      ? {
          transcript: [
            settled.transcript,
            ...beside.map(
              (h) => `Also, not checked here: ${h.title}. ${h.whyNotChecked}`,
            ),
          ].join("\n"),
        }
      : {}),
  };
}

/** A route the words leave without the item: none, the widget's, or a kind with no name. */
function wantsItem(input: string, found: CheckRoute | undefined): boolean {
  if (!found) return true;
  if (found.packId === "widget-not-visible") return true;
  if (!("kind" in found)) {
    // "Quarter close: the text runs over the edge": how one item looks.
    return (
      !hasKindWord(input) &&
      checksFor(input).some((s) => s.symptom === "S-LOOK")
    );
  }
  return (
    !found.query ||
    (!hasKindWord(input) &&
      !saysItsName(input, found.query) &&
      !checksFor(input).some((s) => WITHOUT_ITEM.has(s.symptom)))
  );
}

/** The page is hit-tested only when the question is what covers Apty, or which of its styles reach it. */
async function withLayers(
  look: Look,
  symptoms: readonly SymptomId[],
  read: () => Promise<Layers | undefined> | undefined,
): Promise<Look> {
  if (!symptoms.includes("S-LAYER") && look.about !== "page-css") return look;
  const layers = await Promise.resolve(read()).catch(() => undefined);
  return layers ? { ...look, layers } : look;
}

/** Symptoms that are about everything published, or a setting, unless the message names an item. */
const WITHOUT_ITEM: ReadonlySet<SymptomId> = new Set([
  "S-SAVE",
  "S-REMIND",
  "S-LOCALE",
  "S-ONBOARD",
  "S-LINK",
  "S-SCRIPT",
  "S-LOOK",
  "S-LAYER",
]);

/**
 * Whether a message that names no item leaves one to ask for. A question
 * about all of a kind has none, nor has one that may be about two kinds.
 */
function leavesItemOpen(
  input: string,
  symptoms: readonly SymptomId[],
): boolean {
  return (
    !isAboutAllOfKind(input) &&
    !symptoms.some((s) => WITHOUT_ITEM.has(s)) &&
    !(symptoms.includes("S-LAUNCHER") && symptoms.includes("S-VALIDATION"))
  );
}

/** The item whose own name holds the word that gave the kind: "Start the tour" is a launcher, not a tour. */
async function namedDespiteKind(
  input: string,
  kind: ContentKind,
  sources: ResponderSources,
  runContext: unknown,
): Promise<NamedItem | undefined> {
  const read = await nameEvidence(sources, runContext).catch(() => undefined);
  const said = read ? itemsSaid(input, read.evidence, read.version) : [];
  const [item, ...others] = said;
  if (!item || others.length > 0 || item.kind === kind) return undefined;
  const typed = item.typed ?? item.name;
  if (typed.toLowerCase() !== item.name.toLowerCase()) return undefined;
  const rest = withoutName(input, typed).toLowerCase();
  // "Start the tour … used to kick off the onboarding": the launcher named first is the subject.
  const onboardingLater =
    kind === "checklist" &&
    input.trim().toLowerCase().startsWith(typed.toLowerCase()) &&
    /\bonboarding\b/.test(rest);
  // "Start the tour hangs on the first balloon": a name said in full and first is the subject.
  const leads =
    typed.includes(" ") &&
    input.trim().toLowerCase().startsWith(typed.toLowerCase());
  return onboardingLater || ((leads || !kindSaid(rest)) && !hasKindWord(rest))
    ? item
    : undefined;
}

/**
 * The one item of another kind with exactly this name, when the kind the
 * message says has none: SEs call a launcher a tooltip, and a true name
 * must not be answered as "not published".
 */
async function ofAnotherKind(
  name: string,
  said: ContentKind,
  sources: ResponderSources,
  runContext: unknown,
): Promise<NamedItem | undefined> {
  const read = await nameEvidence(sources, runContext).catch(() => undefined);
  if (!read) return undefined;
  const items = namedItemsIn(`"${name}"`, read.evidence, read.version).filter(
    (item) => item.exact && item.kind !== said,
  );
  return items.length === 1 ? items[0] : undefined;
}

/** The route with the item it is about, or what to ask when the message leaves that open. */
async function withItem(
  route: Route,
  claim: {
    input: string;
    symptoms: readonly SymptomId[];
    /** Whether the words or the SE gave the kind. */
    kindKnown: boolean;
    item?: { name: string; id?: string };
    notListed?: boolean;
  },
  sources: ResponderSources,
  runContext: unknown,
): Promise<{ route: Route } | { ask: NamedItem[]; kind?: ContentKind }> {
  if (!("kind" in route) || ("permalink" in route && route.permalink)) {
    return { route };
  }
  const { input, symptoms, item, notListed } = claim;
  const open = leavesItemOpen(input, symptoms);
  if (!route.query && !item && !notListed && !open) return { route };
  // A 4.x onboarding case runs on the workflow route; its tasks have their own file.
  const kind = symptoms.includes("S-ONBOARD") ? "checklist" : route.kind;
  const only = claim.kindKnown ? kind : undefined;
  const read = await nameEvidence(sources, runContext, only).catch(
    () => undefined,
  );
  const { query: name, ...unnamed } = route;
  if (!read) {
    return {
      route: item || (name && saysItsName(input, name)) ? route : unnamed,
    };
  }
  const known = only ? { kind: only } : {};
  if (notListed) {
    const listed = closeItemsIn(input, read.evidence, read.version, only, true);
    return { ask: listed, ...known };
  }
  const identity = identifyItem(
    {
      message: input,
      ...known,
      ...(name ? { name } : {}),
      ...(item ? { item } : {}),
    },
    read.evidence,
    read.version,
  );
  switch (identity.is) {
    case "asTyped": {
      const other =
        only && name
          ? await ofAnotherKind(name, only, sources, runContext)
          : undefined;
      return {
        route: other
          ? ({
              ...routeForNamed(input, other.kind, other.name),
              saidKind: only,
            } as Route)
          : route,
      };
    }
    case "nothingListed":
      return { route: unnamed };
    case "ask":
      return open || (name && isBesideKind(input, name))
        ? { ask: identity.items, ...known }
        : { route: unnamed };
    case "item":
      if (identity.only && !open) return { route: unnamed };
      return {
        route: {
          ...(identity.item.kind === kind
            ? route
            : routeForNamed(input, identity.item.kind, identity.query)),
          query: identity.query,
          ...(identity.typed ? { typed: identity.typed } : {}),
          ...(identity.only ? { onlyOne: true as const } : {}),
        } as Route,
      };
  }
}

/**
 * The item a name the model gives stands for. The model may have read it
 * out of a sentence, so one the content does not have is asked for, and is
 * not reported as unpublished.
 */
export async function itemOfModel(
  asked: {
    packId: "content-not-visible" | "element-not-found";
    kind: ContentKind;
    name: string;
  },
  sources: Pick<ResponderSources, "clientExtensionId" | "filesOf">,
  runContext: unknown,
): Promise<{ query: string } | WhichItemOutput> {
  const { packId, kind, name } = asked;
  const read = await nameEvidence(sources, runContext, kind).catch(
    () => undefined,
  );
  if (!read) return { query: name };
  const claim = { message: `"${name}"`, kind, name };
  const identity = identifyItem(claim, read.evidence, read.version);
  if (identity.is === "item" && !identity.only) {
    return { query: identity.query };
  }
  if (identity.is !== "ask" && identity.is !== "item") return { query: name };
  const { label } = KINDS[kind];
  const items = identity.is === "ask" ? identity.items : [identity.item];
  return {
    ...whichItemOutput(
      items,
      { packId },
      {
        kind,
        question:
          packId === "element-not-found"
            ? `Apty cannot find the element of this ${label}`
            : `This ${label} is not showing`,
      },
    ),
    note: `No check ran: the published ${label} meant by ${JSON.stringify(name)} is not clear. Ask the user which of these items it is. Say it is not published only if the user gave exactly this as the item's name.`,
  };
}

/** Asks which published item the message means; the pick runs the check it was about to run. */
async function whichItemAnswer(
  input: string,
  asked: { ask: NamedItem[]; kind?: ContentKind },
  runCheck: WhichItemOutput["runCheck"],
  notListed: boolean,
  sources: ResponderSources,
  runContext: unknown,
) {
  await getRedactionMode();
  const label = asked.kind ? KINDS[asked.kind].label : "item";
  return {
    toolName: WHICH_ITEM_TOOL,
    params: applyResultPrivacy(
      { query: input.slice(0, 300) },
      currentValuePolicy(),
    ) as { query: string },
    result: whichItemOutput(asked.ask, runCheck, {
      ...(asked.kind ? { kind: asked.kind } : {}),
      ...(notListed ? { notListed } : {}),
    }),
    transcript: notListed
      ? `The user's ${label} is not among the ${asked.ask.length} published in this environment. No check ran.`
      : `Asked which published ${label} the question is about. No check ran yet.`,
    decision: {
      route: "check",
      ...tabVersionOf(await sources.pageUrlOf(runContext)),
      checkPackId: runCheck.packId,
    } satisfies TurnDecision,
  };
}

/** The route for a kind the published content gave, with the item's own name. */
function routeForNamed(input: string, kind: ContentKind, name: string): Route {
  const route = checkFor(input, kind) ??
    checksFor(input, kind)[0]?.route ??
    widerRoute(input, kind, name)[0]?.route ?? {
      packId: "content-not-visible",
      kind,
    };
  return "kind" in route
    ? { ...route, kind, query: name }
    : { packId: "content-not-visible", kind, query: name };
}

/** A content check of a message that asks about the item's rules lists them in its result. */
function withRulesAsked(route: Route, input: string): Route {
  return route.packId === "content-not-visible" &&
    route.query &&
    asksAboutRules(input)
    ? {
        ...route,
        rules: true,
        ...(hasSymptomWord(input) ? {} : { rulesOnly: true as const }),
      }
    : route;
}

/** Whether the SE's "Ask before reading Apty's files" is on (the policy's `aptyAskFirst` locks it). */
async function askFirstOn(sources: ResponderSources): Promise<boolean> {
  const read = sources.askFirstOf ?? DEFAULT_SOURCES.askFirstOf;
  return (await read?.().catch(() => false)) === true;
}

function rememberIntakeIds(intake: Intake): void {
  rememberCaseIds(
    ...intake.fields.flatMap((f) => (f.field === "version" ? [] : [f.value])),
  );
}

const severalKinds = (routes: readonly Route[]): boolean =>
  new Set(routes.flatMap((r) => ("kind" in r ? [r.kind] : []))).size > 1;

/**
 * Ask-first, first pass: the intake card with the words' kind, or the kind
 * left to the published content, and no content file read. Run checks
 * comes back with `findItem`, and the lookup runs after its intake.
 */
async function askFirstIntake(
  input: string,
  found: CheckRoute | undefined,
  wordKind: ContentKind | undefined,
  sources: ResponderSources,
  runContext: unknown,
) {
  const intakeOf = sources.intakeOf as NonNullable<
    ResponderSources["intakeOf"]
  >;
  const route: Route =
    found && found.packId === "content-not-visible"
      ? found
      : { packId: "content-not-visible", kind: wordKind ?? "workflow" };
  const symptoms = wordKind ? intakeSymptoms(input, route, wordKind) : [];
  const intake = await intakeOf(runContext, { message: input, symptoms });
  rememberIntakeIds(intake);
  if (intake.ready) return undefined;
  return intakeAnswer(input, intake, route, sources, runContext, wordKind, {
    itemKind: wordKind ?? "undecided",
    findItem: true,
  });
}

/**
 * Ask-first, Run checks: the intake pins the case's IDs and context before
 * the lookup reads a file; a card that still waits is shown again.
 */
async function intakeBeforeLookup(
  input: string,
  requested: Route,
  request: NonNullable<Parameters<LocalResponder>[1]["runCheck"]>,
  sources: ResponderSources,
  runContext: unknown,
) {
  const intakeOf = sources.intakeOf;
  if (!intakeOf) return undefined;
  const kind = request.kind as ContentKind | undefined;
  const symptoms = kind ? intakeSymptoms(input, requested, kind) : [];
  const intake = await intakeOf(runContext, {
    message: input,
    symptoms,
    ...(request.context ? { given: request.context } : {}),
    ...(request.fresh ? { recheck: true } : {}),
  });
  rememberIntakeIds(intake);
  if (intake.ready) return undefined;
  return intakeAnswer(input, intake, requested, sources, runContext, kind, {
    itemKind: kind ?? "undecided",
    findItem: true,
  });
}

/**
 * Answers a message the router recognises from the Apty Client's files and
 * the page in the conversation's tab, so the chat can show the check
 * without a model call. Anything else returns undefined and goes to the
 * model.
 */
/** The question each conversation last ran a check for, or was asked its item for. */
const lastQuestions = new Map<
  string,
  LastQuestion & { runCheck?: RunCheckRequest }
>();
onCaseForgotten((conversationId) => {
  lastQuestions.delete(conversationId ?? "");
});

function rememberQuestion(
  conversation: string,
  input: string,
  answer: LocalAnswer,
  runCheck: RunCheckRequest | undefined,
): void {
  const which = answer.toolName === WHICH_ITEM_TOOL;
  if (!which && answer.toolName !== RUN_DIAGNOSIS) return;
  const { kind, name } = answer.params as { kind?: string; name?: string };
  const asked = which
    ? "result" in answer &&
      (answer.result as WhichItemOutput | undefined)?.whichItem?.kind
    : kind;
  if (lastQuestions.size > 50) lastQuestions.clear();
  lastQuestions.set(conversation, {
    input,
    ...(asked === "widget" || isContentKind(asked) ? { kind: asked } : {}),
    ...(name ? { name } : {}),
    ...(which ? { askedWhich: true as const } : {}),
    runCheck: {
      ...(runCheck ?? {
        packId: answer.decision?.checkPackId ?? "",
        ...(isContentKind(asked) ? { kind: asked } : {}),
      }),
      fresh: true,
    },
  });
}

/** The published item a follow-up means: the one it names, of any kind, or the only other one. */
async function followedItem(
  followUp: FollowUp,
  last: LastQuestion,
  sources: ResponderSources,
  runContext: unknown,
): Promise<Partial<Extract<FollowUp, { is: "about" }>>> {
  if (
    followUp.is !== "about" ||
    followUp.quoted ||
    followUp.kind === "widget" ||
    !(followUp.name || followUp.other) ||
    (await askFirstOn(sources))
  ) {
    return {};
  }
  const kind =
    followUp.kind ??
    (followUp.other && last.kind !== "widget" ? last.kind : undefined);
  const read = await nameEvidence(sources, runContext, kind).catch(
    () => undefined,
  );
  if (!read) return {};
  const items = followUp.name
    ? itemsSaid(followUp.name, read.evidence, read.version, kind)
    : closeItemsIn("", read.evidence, read.version, kind, true).filter(
        (item) => item.name.toLowerCase() !== last.name?.toLowerCase(),
      );
  const [item] = items;
  return items.length === 1 && item
    ? { name: item.name, kind: item.kind, quoted: true }
    : {};
}

interface Turn {
  input: string;
  runCheck?: RunCheckRequest;
  /** The question a follow-up was taken for. */
  takenAs?: string;
  /** The last question once more: its files are read afresh. */
  again?: true;
  /** The other problems the message reports, each to ask with a click. */
  alsoAsked: string[];
}

/** What a typed message asks in its conversation; a button's question is asked as it is. */
async function turnOf(
  written: string,
  runCheck: RunCheckRequest | undefined,
  sources: ResponderSources,
  runContext: unknown,
): Promise<Turn> {
  if (runCheck) return { input: written, runCheck, alsoAsked: [] };
  const last = lastQuestions.get(conversationOf(runContext) ?? "");
  const followUp = last && followUpIn(tidied(written), last);
  if (last && followUp) {
    if (followUp.is === "again") {
      return {
        input: last.input,
        takenAs: last.input,
        alsoAsked: [],
        again: true,
        // A `runCheck` counts as "Run checks" pressed, so ask-first asks again.
        ...(last.runCheck && !last.askedWhich && !(await askFirstOn(sources))
          ? { runCheck: last.runCheck }
          : {}),
      };
    }
    const item = await followedItem(followUp, last, sources, runContext);
    const input = questionOf(
      followUp.is === "about" ? { ...followUp, ...item } : followUp,
      last,
    );
    return { input, takenAs: input, alsoAsked: [] };
  }
  const [input = written, ...alsoAsked] = problemsIn(written);
  return { input, alsoAsked };
}

/** Answers each message as what it stands for in its conversation. */
function inConversation(
  respond: LocalResponder,
  sources: ResponderSources,
): LocalResponder {
  return async (written, context) => {
    const { runContext } = context;
    const turn = await turnOf(written, context.runCheck, sources, runContext);
    const answer = await respond(turn.input, {
      ...context,
      ...(turn.runCheck ? { runCheck: turn.runCheck } : {}),
    });
    if (!isLocalAnswer(answer)) return answer;
    rememberQuestion(
      conversationOf(runContext) ?? "",
      turn.input,
      answer,
      turn.runCheck,
    );
    if (!turn.takenAs && turn.alsoAsked.length === 0) return answer;
    const said = applyResultPrivacy(
      {
        ...(turn.takenAs ? { takenAs: turn.takenAs.slice(0, 300) } : {}),
        ...(turn.alsoAsked.length > 0
          ? { alsoAsked: turn.alsoAsked.map((q) => q.slice(0, 300)) }
          : {}),
      },
      currentValuePolicy(),
    ) as object;
    const held =
      turn.again && answer.toolName === CASE_INTAKE && "result" in answer
        ? (answer.result as { runCheck: RunCheckRequest })
        : undefined;
    return {
      ...answer,
      params: { ...(answer.params as object), ...said },
      ...(held
        ? { result: { ...held, runCheck: { ...held.runCheck, fresh: true } } }
        : {}),
    };
  };
}

export function createDiagnosisResponder(
  overrides: Partial<ResponderSources> = {},
): LocalResponder {
  const given = { ...DEFAULT_SOURCES, ...overrides };
  return inConversation(answerQuestion(given), given);
}

function answerQuestion(given: ResponderSources): LocalResponder {
  const respond = async (
    written: string,
    { runContext, runCheck: pressed }: Parameters<LocalResponder>[1],
    onLookup: (lookup: ItemLookup) => void,
  ) => {
    const anyway = pressed?.packId === CHECK_ANYWAY_PACK;
    const runCheck = anyway ? undefined : pressed;
    let input = tidied(written);
    const said = conversationOf(runContext);
    if (said) {
      noteSaid(said, input, ...Object.values(runCheck?.context ?? {}));
    }
    const filesOf = given.filesOf;
    // Re-check (WP10): this pass asks the host again, conditionally; a read
    // that says it comes later in the pass still uses the case's cache.
    const sources = readingOncePerPass(
      runCheck?.fresh && filesOf
        ? {
            ...given,
            filesOf: (context, extensionId, names, options) =>
              filesOf(context, extensionId, names, options ?? { fresh: true }),
          }
        : given,
    );
    if (runCheck?.packId === ASK_AI_PACK) {
      return askAiAnswer(sources, runContext);
    }
    if (runCheck?.packId === ASK_DAPTY_RETRY_PACK) {
      return askDaptyRetryAnswer(sources, runContext);
    }
    if (
      runCheck?.packId === GUIDE_PACK ||
      runCheck?.packId === OWN_WORDS_PACK
    ) {
      return modelRoute(input, sources, runContext);
    }
    if (runCheck?.packId === HANDOFF_PACK) {
      const chosen = handoffOf(runCheck.routeId ?? "");
      return chosen
        ? handoffAnswer(chosen, input, sources, runContext)
        : modelRoute(input, sources, runContext);
    }
    const conversation = conversationOf(runContext) ?? "";
    const picked = pickedIn(conversation, input, runCheck);
    // Owner 3b: Re-check sends the result's kind, which a version may have
    // mapped (a 4.x checklist runs as onboarding); the SE's choice wins.
    const pinned = runCheck?.fresh
      ? chosenKindOf(conversation, input)
      : undefined;
    const request =
      pinned && runCheck ? { ...runCheck, kind: pinned } : runCheck;
    const requested = picked
      ? pickedRoute(input, picked)
      : request
        ? routeCheck(input, request)
        : undefined;
    const lookup = requested ? undefined : routeLookup(input);
    if (lookup && sources.filesOf) {
      return lookupAnswer(input, lookup, sources, runContext);
    }
    let handoff = requested || anyway ? undefined : handoffIn(input);
    if (handoff) {
      const quoted = await withNameQuoted(input, sources, runContext);
      if (quoted) {
        input = quoted;
        handoff = undefined;
      } else if (
        handoff.id === "MIGRATION_SKIPS" &&
        isAboutMigration(input) &&
        !asksWhatMigrationLeft(input) &&
        (await publishedIn(input, sources, runContext))
      ) {
        handoff = undefined;
      }
    }
    if (handoff) return handoffAnswer(handoff, input, sources, runContext);
    const daptyRoute: CheckRoute | undefined =
      !requested && asksAboutDapty(input)
        ? { packId: "dapty-conversation" }
        : undefined;
    const decided = requested ?? daptyRoute ?? checkFor(input);
    const guesses = decided ? [] : checksFor(input).map((r) => r.route);
    let found: CheckRoute | undefined = decided ?? guesses[0];
    // The item is looked up in the published content before the words
    // decide it: a name with no kind word, a typo or a name the patterns
    // miss still picks its kind's check, on 4.x and 5.x alike. Only a
    // message with an Apty subject is looked up, and with ask-first on, not
    // before Run checks (ORG_POLICY.md `aptyAskFirst`).
    // Words that fit two kinds ("popup") decide none: the content does.
    const wordKind =
      found && "kind" in found && !severalKinds(guesses)
        ? found.kind
        : undefined;
    let named: NamedItem[] | undefined;
    const answered =
      !picked && request?.item && isContentKind(request.kind)
        ? { kind: request.kind, name: request.item.name, id: request.item.id }
        : undefined;
    if (answered) {
      named = [{ ...answered, id: answered.id ?? "", exact: true }];
      rememberNamed(conversation, input, named);
    } else if (!daptyRoute && requested && !picked) {
      named =
        "kind" in requested && !request?.findItem
          ? namedBefore(conversation, input, requested.kind)
          : request?.findItem && request.kind
            ? namedBefore(conversation, input, request.kind as ContentKind)
            : undefined;
      if (!named && request?.findItem) {
        const held = await intakeBeforeLookup(
          input,
          requested,
          request,
          sources,
          runContext,
        );
        if (held) return held;
        named = await namedInContent(
          input,
          sources,
          runContext,
          request.kind as ContentKind | undefined,
        );
        if (named) rememberNamed(conversation, input, named);
        else if (!request.kind) {
          found = checkFor(input) ?? checksFor(input)[0]?.route ?? found;
        }
      }
    } else if (
      !daptyRoute &&
      !picked &&
      (severalKinds(guesses) || wantsItem(input, found)) &&
      mayNameItem(input, found)
    ) {
      const held =
        sources.intakeOf && (await askFirstOn(sources))
          ? await askFirstIntake(input, found, wordKind, sources, runContext)
          : undefined;
      if (held) return held;
      named = await namedInContent(input, sources, runContext, wordKind);
      if (!named && wordKind) {
        const other = await namedDespiteKind(
          input,
          wordKind,
          sources,
          runContext,
        );
        named = other && [other];
      }
      if (named) rememberNamed(conversation, input, named);
    }
    // A name the content does not publish is checked as typed, so the
    // answer says it is not published rather than listing every item.
    const typed =
      !named && found && "kind" in found && !found.query
        ? bareItemName(input)
        : undefined;
    if (typed && found && "kind" in found) found = { ...found, query: typed };
    let grounded: ContentKind | undefined;
    if (named) {
      const [first] = named;
      const namedKinds = kindsOf(named);
      if (namedKinds.length > 1 && !request?.kind) {
        return kindQuestionAnswer(
          input,
          namedKinds,
          routeForNamed(input, namedKinds[0] as ContentKind, first?.name ?? ""),
          sources,
          runContext,
        );
      }
      if (first) {
        grounded = first.kind;
        const several = typedForSeveral(named);
        found = routeForNamed(input, first.kind, several ?? first.name);
        if (!several && first.typed && "kind" in found) {
          found = { ...found, typed: first.typed };
        }
      }
    }
    if (!found) return modelRoute(input, sources, runContext);
    const kinds =
      picked || (grounded && !request?.kind) ? [] : kindChoicesIn(input);
    if (kinds.length > 0 && !request?.kind && "kind" in found) {
      return kindQuestionAnswer(input, kinds, found, sources, runContext);
    }
    // A kind the request carries is chosen as the words offer it, so a
    // feature a version names differently ("onboarding" on 5.x) still gets
    // its version note; the content's kind decides only a first question.
    const chosen =
      picked?.kind ??
      answered?.kind ??
      kinds.find((kind) => kind === request?.kind) ??
      (request?.kind ? undefined : grounded);
    let route: CheckRoute =
      found.packId === "dapty-conversation"
        ? found
        : picked
          ? found
          : withRulesAsked(withWorkflowSymptom(found, input, chosen), input);
    const symptoms = intakeSymptoms(
      input,
      route,
      chosen,
      grounded,
      picked?.routeId,
    );
    // A plain "does not start" is both start symptoms, but no word set the route's.
    if (
      route.packId === "content-not-visible" &&
      route.kind === "workflow" &&
      !route.symptom &&
      symptoms.includes("S-LAUNCH") &&
      !symptoms.includes("S-LIST")
    ) {
      route = { ...route, symptom: "S-LAUNCH" };
    }
    let intake: Intake | undefined;
    let versionNotes: VersionNote[] = [];
    const intakeOf = sources.intakeOf;
    if (symptoms.length > 0 && intakeOf) {
      const askIntake = async (wanted: readonly SymptomId[]) => {
        const asked = await intakeOf(runContext, {
          message: input,
          symptoms: wanted,
          ...(runCheck?.context ? { given: runCheck.context } : {}),
          ...(runCheck?.fresh ? { recheck: true } : {}),
        });
        rememberCaseIds(
          ...asked.fields.flatMap((f) =>
            f.field === "version" ? [] : [f.value],
          ),
        );
        return asked;
      };
      intake = await askIntake(symptoms);
      // Owner C15 step 4: once the version is known, a feature it names
      // differently runs that version's checks, and one it lacks runs none.
      const named = intake.symptoms.some((s) => VERSION_NAMED.has(s))
        ? symptomsForVersion(
            intake.symptoms,
            intakeVersionOf(intake) ??
              tabVersionOf(await sources.pageUrlOf(runContext)).version,
          )
        : { symptoms: intake.symptoms, notes: [] };
      if (named.notes.length > 0) {
        if (named.symptoms.length === 0) {
          return notInVersionAnswer(named.notes, route, sources, runContext);
        }
        versionNotes = named.notes;
        route = routeForVersion(route, named.symptoms);
        intake = await askIntake(named.symptoms);
      }
      if (!intake.ready) {
        return intakeAnswer(
          input,
          intake,
          route as Route,
          sources,
          runContext,
          chosen,
          undefined,
          picked,
        );
      }
    }
    if (route.packId !== "dapty-conversation") {
      const settledItem = named?.length === 1 ? named[0] : picked?.item;
      if (intake) onLookup({ route, intake });
      const identified = await withItem(
        route,
        {
          input,
          symptoms: [...symptoms, ...(intake?.symptoms ?? [])],
          kindKnown:
            Boolean(chosen ?? request?.kind) ||
            hasKindWord(input) ||
            kindSaid(input.toLowerCase()) !== undefined,
          ...(settledItem ? { item: settledItem } : {}),
          ...(request?.notListed ? { notListed: true } : {}),
        },
        sources,
        runContext,
      );
      if ("ask" in identified) {
        return whichItemAnswer(
          input,
          identified,
          picked
            ? { packId: ROUTE_PACK, routeId: picked.routeId }
            : { packId: route.packId },
          request?.notListed === true,
          sources,
          runContext,
        );
      }
      route = identified.route;
      if (intake && "kind" in route) {
        const own = symptomsOfItem(
          intake.symptoms,
          route.kind,
          withoutName(input, route.typed ?? route.query),
        );
        intake = { ...intake, symptoms: own };
      }
    }
    // The URL policy every tool result gets on its way to the model
    // (tools/index.ts): the answer is kept in the session and read next turn.
    await getRedactionMode();
    const policy = currentValuePolicy();
    if (chosen) {
      const asked = applyResultPrivacy(
        { question: input.slice(0, 300) },
        policy,
      ) as { question: string };
      rememberChosenKind(conversation, asked.question, chosen);
    }
    const params = applyResultPrivacy(paramsOf(route), policy) as ReturnType<
      typeof paramsOf
    >;
    const decisionNow = async () =>
      ({
        route: "check",
        ...tabVersionOf(await sources.pageUrlOf(runContext)),
        checkPackId: route.packId,
      }) satisfies TurnDecision;
    const askDaptyOf =
      intake && asksDaptyFor(intake.symptoms) ? sources.askDaptyOf : undefined;
    // Ask Dapty runs beside the checks and only adds to the result: its
    // outcome never reaches the checks, their rows or the transcript.
    const askDapty = async (
      push: (row: ChecklistRow) => void,
    ): Promise<AskDaptySummary | undefined> => {
      if (!askDaptyOf || !intake) return undefined;
      const versionField = intake.fields.find((f) => f.field === "version");
      const tabVersion = (await decisionNow()).version;
      const version =
        (versionField?.value as AptyVersion | undefined) ??
        (tabVersion === "4.x" || tabVersion === "5.x" ? tabVersion : undefined);
      return runCaseAskDapty({
        question: input,
        symptoms: intake.symptoms,
        version,
        ask: (version, question) =>
          askDaptyOf(version, question, caseSignal(conversationOf(runContext))),
        push,
      });
    };
    // Ask Dapty's outcome joins the case for Ask AI anyway (owner U-3: no
    // KB card fallback; on give-up or failure, the result and Ask AI anyway).
    const withOutcome = async (
      dapty: AskDaptySummary | undefined,
      checksDone: Promise<unknown>,
    ): Promise<{ askDapty: AskDaptySummary } | undefined> => {
      if (!dapty) return undefined;
      // Ask Dapty can settle before the case is remembered; its outcome
      // joins the case only once the checks have settled (WP12).
      await checksDone.catch(() => undefined);
      rememberCaseAskDapty(conversationOf(runContext) ?? "", {
        kind: dapty.kind,
      });
      return { askDapty: dapty };
    };
    const checks = async (push: (row: ChecklistRow) => void = () => {}) => {
      const run = (of: CheckRoute) =>
        intake
          ? runCaseRoute(
              input,
              of,
              intake,
              sources,
              runContext,
              policy,
              push,
              versionNotes,
            )
          : runRoute(of, sources, runContext, policy);
      const settled = await run(route);
      return withAlsoHandoffs(
        { ...settled, result: withRuleRegistry(settled.result) },
        input,
      );
    };
    if (!sources.streamRows) {
      const running = checks();
      const [settled, extra] = await Promise.all([
        running,
        askDapty(() => {}).then((d) => withOutcome(d, running)),
      ]);
      return {
        toolName: RUN_DIAGNOSIS,
        params,
        ...(extra
          ? { ...settled, result: { ...settled.result, ...extra } }
          : settled),
        decision: await decisionNow(),
      };
    }
    // The decision as known now; the check may learn the tab's version, so
    // the final result carries it again.
    const decision = await decisionNow();
    const channel = createRowChannel();
    let rows: ChecklistRow[] = [];
    const push = (row: ChecklistRow) => {
      rows = withRow(rows, row);
      channel.push(row);
    };
    const checklist = () =>
      rows.length > 0 ? { checklist: keptChecklist(rows, policy) } : {};
    if (intake) push(contextRow(intake));
    const unwatch = watchCaseFetches(conversationOf(runContext), (event) =>
      push(loadRow(event, decision.version)),
    );
    const running = checks(push);
    // C7: the result shows as soon as the checks finish; Ask Dapty's
    // guidance is added to it when it settles.
    const final = running
      .then(async (settled) => ({
        ...settled,
        result: { ...settled.result, ...checklist() },
        decision: await decisionNow(),
      }))
      .finally(() => {
        unwatch();
        channel.close();
      });
    // Ask Dapty's row settles after the result: the kept checklist is sent again with it.
    const after = askDapty(push)
      .then((d) => withOutcome(d, running))
      .then((extra) => ({ ...extra, ...checklist() }));
    return {
      toolName: RUN_DIAGNOSIS,
      params,
      decision,
      progress: channel.rows,
      final,
      after,
    };
  };
  return given.streamRows
    ? (input, options) => streamedWhenSlow(respond, given, input, options)
    : (input, options) => respond(input, options, () => {});
}

/** The check an item is being looked up for in the published content. */
interface ItemLookup {
  route: Route;
  intake: Intake;
}

type Answering = Promise<Awaited<ReturnType<LocalResponder>>>;

const SLOW_LOOKUP_MS = 1_000;

/**
 * The live checklist starts with the checks, once the item is known. When
 * the file that names the item is slow it starts at once instead, so the SE
 * sees what is being read; the answer is the one the lookup leads to.
 */
async function streamedWhenSlow(
  respond: (
    input: string,
    options: Parameters<LocalResponder>[1],
    onLookup: (lookup: ItemLookup) => void,
  ) => Answering,
  sources: ResponderSources,
  input: string,
  options: Parameters<LocalResponder>[1],
): Answering {
  const conversation = conversationOf(options.runContext);
  const channel = createRowChannel();
  let shown: ChecklistRow[] = [];
  const show = (row: ChecklistRow) => {
    shown = withRow(shown, row);
    channel.push(row);
  };
  // Owner U-1: what the live checklist showed stays above the result.
  const withShown = <T>(output: T): T => {
    const { checklist } = output as { checklist?: ChecklistRow[] };
    return checklist
      ? {
          ...output,
          checklist: checklist.reduce(
            withRow,
            keptChecklist(shown, currentValuePolicy()),
          ),
        }
      : output;
  };
  let unwatch = () => {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onSlow: (lookup: ItemLookup) => void = () => {};
  const slow = new Promise<ItemLookup>((resolve) => {
    onSlow = resolve;
  });
  const answering = respond(input, options, (lookup) => {
    show(contextRow(lookup.intake));
    unwatch = watchCaseFetches(conversation, (event) =>
      show(loadRow(event, intakeVersionOf(lookup.intake) ?? "unknown")),
    );
    timer = setTimeout(() => onSlow(lookup), SLOW_LOOKUP_MS);
  }).finally(() => {
    clearTimeout(timer);
    unwatch();
  });
  const first = await Promise.race([
    answering.then((answer) => ({ answer })),
    slow.then((lookup) => ({ lookup })),
  ]);
  if ("answer" in first) return first.answer;
  await getRedactionMode();
  const answered = answering.then((answer) => {
    if (!answer || !isLocalAnswer(answer)) {
      throw new Error("The check did not run");
    }
    return answer;
  });
  const final = answered
    .then(async (answer) => {
      for await (const row of answer.progress ?? []) channel.push(row);
      const settled = await settledAnswer(answer);
      return { ...settled, result: withShown(settled.result) };
    })
    .finally(() => channel.close());
  return {
    toolName: RUN_DIAGNOSIS,
    params: applyResultPrivacy(
      paramsOf(first.lookup.route),
      currentValuePolicy(),
    ),
    decision: {
      route: "check",
      ...tabVersionOf(await sources.pageUrlOf(options.runContext)),
      checkPackId: first.lookup.route.packId,
    },
    progress: channel.rows,
    final,
    after: answered
      .then((answer) => (answer.final ? answer.after : undefined))
      .then((extra) => extra && withShown(extra))
      .catch(() => undefined),
  };
}

/**
 * The message with a published name in it quoted, when only that name made
 * it read as a hand-off ("the export pdf basics workflow is not visible").
 * Ask-first reads nothing yet, so there the hand-off stands.
 */
async function withNameQuoted(
  input: string,
  sources: ResponderSources,
  runContext: unknown,
): Promise<string | undefined> {
  if (!hasKindWord(input) || (await askFirstOn(sources))) return undefined;
  const read = await nameEvidence(sources, runContext).catch(() => undefined);
  if (!read) return undefined;
  const lower = input.toLowerCase();
  for (const { name } of namedItemsIn(input, read.evidence, read.version)) {
    const at = lower.indexOf(name.toLowerCase());
    if (at < 0) continue;
    const quoted = `${input.slice(0, at)}"${name}"${input.slice(at + name.length)}`;
    if (!handoffIn(quoted)) return quoted;
  }
  return undefined;
}

/** Whether the published names are worth reading for a message. */
function mayNameItem(input: string, found: CheckRoute | undefined): boolean {
  if (found) return namesAptySubject(input) || mayHoldName(input);
  if (asksToCheck(input) && namesAptySubject(input)) return true;
  return (
    reportsProblem(input) && (namesAptySubject(input) || mayHoldName(input))
  );
}

/** A request to the browser agent itself, which stays with the model. */
const COMMAND =
  /^\s*(?:please\s+|can you\s+|could you\s+)*(?:open|click|navigate|go to|take|capture|scroll|type|fill|close|switch|list|get|read|fetch|show|summari[sz]e|compare|analy[sz]e|inspect|run|find|count|extract|download|copy|translate|search)\b/i;

export interface GuideOptions {
  /** Whether an AI key is set. */
  hasKey: () => Promise<boolean>;
  /** The policy's `classifierSendsNames`. */
  sendsNamesOf?: () => Promise<boolean>;
}

/**
 * The turn after every check, lookup and file read has passed on a
 * message: with a key, one classifier request, and its valid choice runs
 * the check; otherwise the guided picker. With no key, a how-to question
 * goes to Ask Dapty. A request for the browser agent, or a how-to with a
 * key, stays the model's.
 */
export function createGuideResponder(
  diagnose: LocalResponder,
  { hasKey, sendsNamesOf }: GuideOptions,
  overrides: Partial<ResponderSources> = {},
): LocalResponder {
  const sources = { ...DEFAULT_SOURCES, ...overrides };
  const answer: LocalResponder = async (written, context) => {
    const input = tidied(written);
    const { runContext, runCheck } = context;
    const asked =
      runCheck?.packId === GUIDE_PACK || runCheck?.packId === CHECK_ANYWAY_PACK;
    if (!input.trim() || (runCheck && !asked)) return undefined;
    const key = await hasKey().catch(() => false);
    const howTo = !asked && asksHowTo(input);
    // "What is a cost centre stopped showing" is no question once the item's name is out.
    const holdsName =
      howTo && reportsTrouble(input.toLowerCase())
        ? await publishedIn(input, sources, runContext)
        : undefined;
    if (
      howTo &&
      (!holdsName || asksHowTo(withoutName(input, holdsName.name)))
    ) {
      return key ? undefined : howToAnswer(input, sources, runContext);
    }
    const problem = reportsProblem(input.replace(AGAIN, ""));
    const words = problemOnly(input.toLowerCase());
    const nameable =
      asked ||
      problem ||
      (!key && mayHoldName(input)) ||
      words !== undefined ||
      namesAptySubject(input) ||
      (asksToCheck(input) && mayHoldName(input));
    const held =
      !nameable || (await askFirstOn(sources))
        ? undefined
        : await nameEvidence(sources, runContext).catch(() => undefined);
    const near = held
      ? closeItemsIn(input, held.evidence, held.version, undefined, true)
      : [];
    const named = near.some((item) => item.score >= NAMED);
    // With a key, the model answers a request to the browser agent, and a
    // chat that reports no problem and is about nothing of Apty's.
    if (key && !asked) {
      const about =
        named ||
        words !== undefined ||
        namesAptySubject(input) ||
        APTY_THING.test(input) ||
        (problem && !OWN_ACTION.test(input));
      // Without the name: "Close Books?" is no request to close anything.
      const asks = input
        .toLowerCase()
        .replace(named ? (near[0]?.said ?? "") : "", "");
      if (!about || (COMMAND.test(asks) && !(named && problem))) {
        return undefined;
      }
    }
    const hinted = words ? undefined : topicHintedIn(input);
    let suggestion: GuideSuggestion = words
      ? { routeId: words }
      : hinted
        ? { handoffId: hinted }
        : {};
    if (key && !asked) {
      await getRedactionMode();
      const policy = currentValuePolicy();
      const items = near.map(({ kind, name, id }) => ({ kind, name, id }));
      const sent = applyResultPrivacy(
        // Masked whole: a cut or escaped secret no longer looks like one.
        {
          message: redactText(input),
          names: items.slice(0, 50).map((i) => redactText(i.name)),
        },
        policy,
      ) as { message: string; names: string[] };
      const sendsNames = await (
        sendsNamesOf ??
        (async () => classifierSendsNames(await loadOrgPolicy()))
      )().catch(() => false);
      const read = await classifyRoute(
        (await sources.askAiSlotsOf?.().catch(() => [])) ?? [],
        {
          message: sent.message,
          items: items
            .slice(0, 50)
            .map((item, i) => ({ ...item, name: sent.names[i] ?? "" })),
          sendsNames,
        },
        caseSignal(conversationOf(runContext)),
      );
      if (read) {
        const { choice } = read;
        const item =
          choice.kind === "route" && choice.item
            ? items.find(
                (i) => i.id === choice.item?.id && i.kind === choice.item.kind,
              )
            : undefined;
        if (read.confidence >= CLASSIFIER_THRESHOLD) {
          const answer = await diagnose(input, {
            ...context,
            runCheck:
              choice.kind === "handoff"
                ? { packId: HANDOFF_PACK, routeId: choice.handoffId }
                : {
                    packId: ROUTE_PACK,
                    routeId: choice.routeId,
                    ...(item
                      ? {
                          kind: item.kind,
                          item: { name: item.name, id: item.id },
                        }
                      : {}),
                  },
          });
          if (isLocalAnswer(answer)) {
            const label =
              choice.kind === "handoff"
                ? (handoffOf(choice.handoffId)?.title ?? "")
                : routeSpec(choice.routeId).label;
            return withReadAs(answer, input, label, item);
          }
        }
        suggestion =
          choice.kind === "handoff"
            ? { handoffId: choice.handoffId }
            : { routeId: choice.routeId, ...(item ? { item } : {}) };
      }
    }
    if (key && !asked && !problem && !named) return undefined;
    const item = held
      ? itemsSaid(input, held.evidence, held.version)[0]
      : undefined;
    const wide = asked
      ? undefined
      : widelyRead(
          withoutName(input, item?.typed ?? item?.name).toLowerCase(),
          item?.kind,
        );
    if (wide) {
      const answer = await diagnose(input, {
        ...context,
        runCheck: {
          packId: ROUTE_PACK,
          ...wide,
          ...(item ? { item: { name: item.name, id: item.id } } : {}),
        },
      });
      if (isLocalAnswer(answer)) {
        return withReadAs(answer, input, routeSpec(wide.routeId).label, item);
      }
    }
    return guideAnswer(input, near, suggestion, sources, runContext);
  };
  return inConversation(answer, sources);
}

const withoutName = (input: string, name: string | undefined): string => {
  const at = name ? input.toLowerCase().indexOf(name.toLowerCase()) : -1;
  return at < 0 || !name
    ? input
    : `${input.slice(0, at)} ${input.slice(at + name.length)}`.trim();
};

/** The published item the message names, when its files may be read without asking. */
async function publishedIn(
  input: string,
  sources: ResponderSources,
  runContext: unknown,
): Promise<NamedItem | undefined> {
  if (await askFirstOn(sources)) return undefined;
  const read = await nameEvidence(sources, runContext).catch(() => undefined);
  return read ? itemsSaid(input, read.evidence, read.version)[0] : undefined;
}

/** The answer with what the message was read as, so the card can say it and offer the picker. */
function withReadAs(
  answer: LocalAnswer,
  input: string,
  label: string,
  item: { name: string } | undefined,
): LocalAnswer {
  const readAs = applyResultPrivacy(
    {
      label,
      ...(item ? { item: item.name } : {}),
      question: input.slice(0, 300),
    },
    currentValuePolicy(),
  );
  return { ...answer, params: { ...(answer.params as object), readAs } };
}

async function guideAnswer(
  input: string,
  near: readonly CloseItem[],
  suggestion: GuideSuggestion,
  sources: ResponderSources,
  runContext: unknown,
) {
  await getRedactionMode();
  const close = near.filter((item) => item.score >= OFFERED);
  const output = guideOutput(close, suggestion);
  return {
    toolName: GUIDE_TOOL,
    params: applyResultPrivacy(
      { query: input.slice(0, 300) },
      currentValuePolicy(),
    ) as { query: string },
    result: output,
    transcript:
      "Asked what the problem is about and what is wrong. No check ran yet.",
    decision: {
      route: "check",
      ...tabVersionOf(await sources.pageUrlOf(runContext)),
      checkPackId: GUIDE_PACK,
    } satisfies TurnDecision,
  };
}

const APTY_THING = /\b(?:apty|widget|studio)\b|\b[\w-]+\.json\b/i;
/** "Do that again" asks for a repeat; only with other words is it a problem coming back. */
const AGAIN = /\bagain\b/gi;
/** A control of the page itself the user cannot use: the browser agent looks at the page. */
const OWN_ACTION =
  /\bwhy (?:can't|cannot|can not) i (?:click|press|type|submit|edit|fill)\b/i;
/** How near a published name must come to the words to count as named in them. */
const NAMED = 0.8;
/** How near a published name must come to the words to be offered in the picker. */
const OFFERED = 0.4;

/** With no AI key, a how-to question gets Ask Dapty's guidance; no file is read. */
async function howToAnswer(
  input: string,
  sources: ResponderSources,
  runContext: unknown,
) {
  const tab = tabVersionOf(await sources.pageUrlOf(runContext));
  const known = tab.version === "4.x" || tab.version === "5.x";
  const askDaptyOf = sources.askDaptyOf;
  const channel = createRowChannel();
  const final = runCaseAskDapty({
    question: input,
    // One KB holds both versions' documents; an unknown version is not named.
    version: tab.version === "4.x" ? "4.x" : "5.x",
    ...(known ? {} : { unversioned: true as const }),
    ask: (version, question) =>
      askDaptyOf
        ? askDaptyOf(version, question, caseSignal(conversationOf(runContext)))
        : Promise.resolve({ kind: "not_set_up", reason: "no_policy" }),
    push: (row) => channel.push(row),
  })
    .then((summary) => {
      const topic =
        summary?.kind === "kb_answer"
          ? undefined
          : handoffOf(topicAskedIn(input) ?? "");
      return {
        result: {
          askDapty: summary,
          ...(topic ? { handoff: shownHandoff(topic) } : {}),
        },
        transcript: [summary?.label, topic && notCheckedNote(topic)]
          .filter(Boolean)
          .join("\n"),
      };
    })
    .finally(() => channel.close());
  return {
    toolName: ASK_DAPTY_RETRY_TOOL,
    params: { question: input.slice(0, 300) },
    decision: { route: "model", ...tab, howTo: true } satisfies TurnDecision,
    progress: channel.rows,
    final,
  };
}

/**
 * SE flow WP12: Ask AI anyway, from the conversation's last case. Streams
 * "Asking <model>…", then the AI answer that passed the citation check, or
 * "Not enough evidence".
 */
async function askAiAnswer(sources: ResponderSources, runContext: unknown) {
  const pageUrl = await sources.pageUrlOf(runContext);
  const channel = createRowChannel();
  const last = lastCaseOf(conversationOf(runContext) ?? "");
  const slots = (await sources.askAiSlotsOf?.().catch(() => [])) ?? [];
  const final = askAiRun({
    last,
    slots,
    push: (row) => channel.push(row),
  })
    .then((output) => ({
      result: output,
      transcript: askAiTranscript(output),
    }))
    .finally(() => channel.close());
  return {
    toolName: ASK_AI_TOOL,
    params: { question: (last?.question ?? "").slice(0, 300) },
    decision: {
      route: "model",
      ...tabVersionOf(pageUrl),
    } satisfies TurnDecision,
    progress: channel.rows,
    final,
  };
}

/**
 * Owner A4: the SE's Retry after Ask Dapty timed out. Asks the last case's
 * question once more, for its version and symptoms; nothing else asks again.
 */
async function askDaptyRetryAnswer(
  sources: ResponderSources,
  runContext: unknown,
) {
  const conversation = conversationOf(runContext) ?? "";
  const last = lastCaseOf(conversation);
  const version =
    last && last.caseRun.version !== "unknown"
      ? last.caseRun.version
      : undefined;
  const askDaptyOf = sources.askDaptyOf;
  const channel = createRowChannel();
  const final = runCaseAskDapty({
    question: last?.question ?? "",
    symptoms: last?.caseRun.symptoms ?? [],
    version: askDaptyOf ? version : undefined,
    ask: (v, question) =>
      askDaptyOf
        ? askDaptyOf(v, question, caseSignal(conversation), { retry: true })
        : Promise.resolve({ kind: "not_set_up", reason: "no_policy" }),
    push: (row) => channel.push(row),
  })
    .then((summary) => {
      if (summary) {
        rememberCaseAskDapty(conversation, { kind: summary.kind });
      }
      return {
        result: { askDapty: summary },
        // Guidance is for the SE only, never the model's transcript (WP11 item 6).
        transcript: summary?.label ?? "",
      };
    })
    .finally(() => channel.close());
  return {
    toolName: ASK_DAPTY_RETRY_TOOL,
    params: { question: (last?.question ?? "").slice(0, 300) },
    decision: {
      route: "check",
      ...tabVersionOf(await sources.pageUrlOf(runContext)),
    } satisfies TurnDecision,
    progress: channel.rows,
    final,
  };
}

/**
 * SE flow WP10: an enabled symptom (CASE_SYMPTOMS) runs as a case. The route's
 * check pack runs as today and keeps its card; the case adds its groups
 * beside it (4.x: the WP9 groups with the page facts; 5.x: the pack's gates
 * and the WP8 rows), reusing every file the pack read. Anything else is the
 * route's check as before.
 */
/** An onboarding task has no content kind of its own: its route says so, or the workflow check reads its name as a flow's. */
const withOnboarding = (
  route: CheckRoute,
  symptoms: readonly SymptomId[],
): CheckRoute =>
  route.packId === "content-not-visible" &&
  route.kind === "workflow" &&
  symptoms.length > 0 &&
  symptoms.every((s) => s === "S-ONBOARD")
    ? { ...route, onboarding: true }
    : route;

async function runCaseRoute(
  input: string,
  asked: CheckRoute,
  intake: Intake,
  sources: ResponderSources,
  runContext: unknown,
  policy: ReturnType<typeof currentValuePolicy>,
  pushRow: (row: ChecklistRow) => void,
  versionNotes: readonly VersionNote[] = [],
): Promise<{ result: DiagnosisResult; transcript: string }> {
  const paused = disabledRules(await loadOrgPolicy());
  const push = (row: ChecklistRow) => pushRow(pausedRow(row, paused));
  const symptoms = intake.symptoms.filter((s) => CASE_SYMPTOMS.has(s));
  const route = withOnboarding(asked, symptoms);
  const filesOf = sources.filesOf;
  const givenVersion = intake.fields.find((f) => f.field === "version")?.value;
  const versionAt = (url: string | undefined) =>
    givenVersion === "4.x" || givenVersion === "5.x"
      ? givenVersion
      : tabVersionOf(url).version;
  if (
    symptoms.length === 0 &&
    filesOf &&
    route.packId === "widget-not-visible"
  ) {
    const settled = await runRoute(route, sources, runContext, policy);
    const pageUrl = await sources.pageUrlOf(runContext);
    const version = settled.result.aptyVersion ?? versionAt(pageUrl);
    if (version !== "4.x" && version !== "5.x") return settled;
    const clientExtensionId = await sources.clientExtensionId();
    const page = await runWidgetPage(
      version,
      {
        load: (names) =>
          filesOf(runContext, clientExtensionId, names, { fresh: false }),
        readPage4x: async () =>
          (await sources.page4xOf?.(runContext, { steps: [] })) ?? undefined,
        readPage5x: async () => await sources.page5xOf?.(runContext),
        ...(pageUrl ? { pageUrl } : {}),
      },
      {
        wrongEnvironment:
          leadingRoute(input.toLowerCase(), undefined) === "WRONG_ENVIRONMENT",
        notHere: settled.result.verdict.causes.some((c) =>
          NO_PLAYER_HERE.has(c.ruleId),
        ),
      },
    ).catch(() => undefined);
    const beside = page && pausedCaseRun(page, paused);
    return beside
      ? withCaseRun(
          withFoundBeside(settled, beside),
          beside,
          input,
          versionNotes,
          runContext,
          policy,
        )
      : settled;
  }
  if (symptoms.length === 0 || !filesOf) {
    return runRoute(route, sources, runContext, policy);
  }
  const query =
    "query" in route
      ? route.query
      : symptoms.includes("S-SCRIPT") && !("kind" in route)
        ? namesGivenIn(input)[0]
        : undefined;
  const pageUrl = await sources.pageUrlOf(runContext);
  const version = versionAt(pageUrl);
  const clientExtensionId = await sources.clientExtensionId();
  const load = (names: readonly string[]) =>
    filesOf(runContext, clientExtensionId, names);
  const conversation = conversationOf(runContext) ?? "";
  const key = `${symptoms.join()}|${query ?? ""}`;
  const previous = previousCaseRows(conversation, key);
  // The case reuses every file the check pack read and fetches only the rest (one read per file per case).
  let read: ClientEvidence | undefined;
  const recording: ResponderSources = {
    ...sources,
    filesOf: async (context, extensionId, names, options) => {
      const got = await (options
        ? filesOf(context, extensionId, names, options)
        : filesOf(context, extensionId, names));
      // A later read of tenant- or application-level files names no
      // environment: keep the one the earlier read found (A-10).
      const envId = got.envId ?? read?.envId;
      read = read
        ? {
            ...got,
            ...(envId ? { envId } : {}),
            files: { ...read.files, ...got.files },
            observedNames: [
              ...new Set([...read.observedNames, ...got.observedNames]),
            ],
          }
        : got;
      return got;
    },
  };
  const settled = await runRoute(route, recording, runContext, policy);
  if (version !== "5.x" && version !== "4.x") return settled;
  const loadOnce = async (
    names: readonly string[],
  ): Promise<ClientEvidence> => {
    const known = read;
    const missing = names.filter((n) => !known?.files[n]);
    // After the check pack's read, this pass's fresh read is done: the rest,
    // and what it read only for timestamps (content-config.json), come from
    // the case's replay cache.
    const fetched =
      missing.length === 0
        ? undefined
        : known
          ? await filesOf(runContext, clientExtensionId, missing, {
              fresh: false,
            })
          : await load(missing);
    const base = known ??
      fetched ?? {
        connection: { ok: true as const },
        observedNames: [],
        files: {},
      };
    const files = Object.fromEntries(
      names.flatMap((n) => {
        const file = fetched?.files[n] ?? known?.files[n];
        return file ? [[n, file] as const] : [];
      }),
    );
    return { ...base, files };
  };
  // The user's file, once, for a case that runs User history (both
  // versions): the groups read it from the case's evidence.
  const user = groupsForVersion(symptoms, version).some((g) =>
    USER_GROUPS.has(g),
  )
    ? await sources.userFileOf?.(runContext).catch(() => undefined)
    : undefined;
  const loadCase = user
    ? async (names: readonly string[]): Promise<ClientEvidence> => {
        const got = await loadOnce(names);
        return { ...got, files: { ...got.files, [user.name]: user } };
      }
    : loadOnce;
  const said = query ? input.replaceAll(query, " ") : input;
  const autoStart = autoStartSaid(said, symptoms);
  const excess = excessOf(
    said,
    "excess" in route ? route.excess : undefined,
    symptoms,
  );
  const reported = reportedOf(said, symptoms);
  const look =
    symptoms.includes("S-LOOK") || symptoms.includes("S-LAYER")
      ? await withLayers(lookOf(input), symptoms, () =>
          sources.layersOf?.(runContext, version),
        )
      : undefined;
  const readOtherList = sources.otherListOf
    ? (applicationId: string, environmentId: string, file: string) =>
        sources.otherListOf?.(runContext, applicationId, environmentId, file) ??
        Promise.resolve(undefined)
    : undefined;
  // A 5.x tooltip, launcher or validation case asks the element check for
  // the item's own element (the 4.x case reads it with the page facts),
  // serving its files from what the case already read.
  const toolKind = symptoms
    .map((s) => TOOL_KIND[s])
    .find((k) => k !== undefined);
  const elementChecked =
    version === "5.x" && toolKind && query
      ? route.packId === "element-not-found" && route.kind === toolKind
        ? settled.result
        : (
            await runRoute(
              { packId: "element-not-found", kind: toolKind, query },
              { ...sources, filesOf: (_c, _e, names) => loadOnce(names) },
              runContext,
              policy,
            )
          ).result
      : undefined;
  const toolElement = elementChecked
    ? toolElementOf(elementChecked)
    : undefined;
  const language = "language" in route ? route.language : undefined;
  const step = "step" in route ? route.step : undefined;
  let snippetRelease: string | undefined;
  // The check's own card stays as it was; the case adds the groups' rows beside it.
  const ran =
    version === "4.x"
      ? await runCase4x(symptoms, query, {
          checked: settled.result,
          load: loadCase,
          ...(readOtherList ? { readOtherList } : {}),
          said,
          ...(autoStart ? { autoStart } : {}),
          ...(excess ? { excess } : {}),
          ...(reported ? { reported } : {}),
          ...(look ? { look } : {}),
          readPage: async (request) => {
            const page = await sources.page4xOf?.(runContext, request);
            snippetRelease ??= clientRelease4x(page?.snippet?.clientVersion);
            return page;
          },
          ...(pageUrl ? { pageUrl } : {}),
          ...(language ? { language } : {}),
          ...(step ? { step } : {}),
          ...(sources.sleep ? { sleep: sources.sleep } : {}),
          watchSignal: caseSignal(conversationOf(runContext)),
          onRow: push,
          ...(previous ? { previous } : {}),
          online:
            typeof navigator === "undefined" || navigator.onLine !== false,
        })
      : await runCase5x(symptoms, query, settled.result, {
          ...(excess ? { excess } : {}),
          ...(reported ? { reported } : {}),
          ...(look ? { look } : {}),
          ...(isAboutMigration(said) ? { migrated: true } : {}),
          load: loadCase,
          ...(readOtherList ? { readOtherList } : {}),
          said,
          ...((await sources.page5xOf?.(runContext).catch(() => undefined)) ??
            {}),
          ...(sources.scriptLookupsOf
            ? {
                readLookups: (refs: SelectorRef[]) =>
                  sources.scriptLookupsOf?.(runContext, refs) ??
                  Promise.resolve(undefined),
              }
            : {}),
          ...(sources.worldReadsOf
            ? {
                readWorld: (request: WorldReadRequest) =>
                  sources.worldReadsOf?.(runContext, request) ??
                  Promise.resolve(undefined),
              }
            : {}),
          ...(sources.salesforceFrameOf
            ? {
                readSalesforceFrame: () =>
                  sources.salesforceFrameOf?.(runContext) ??
                  Promise.resolve(undefined),
              }
            : {}),
          ...(sources.ruleResultsOf
            ? {
                prepare: async (evidence: ClientEvidence) =>
                  (await sources.ruleResultsOf?.(
                    runContext,
                    evidence,
                    pageUrl,
                  )) ?? evidence,
              }
            : {}),
          ...(toolElement ? { toolElement } : {}),
          ...(language ? { language } : {}),
          ...(pageUrl ? { pageUrl } : {}),
          onRow: push,
          ...(previous ? { previous } : {}),
        });
  const all = pausedCaseRun(ran, paused);
  const caseRun = excess ? onlyExcess(all, excess) : all;
  rememberCaseRows(conversation, key, caseRun.rows);
  const own = excess ? withoutOwnCauses(settled, excess) : settled;
  return withCaseRun(
    snippetRelease
      ? {
          ...own,
          result: { ...own.result, playerRelease: snippetRelease },
        }
      : own,
    caseRun,
    input,
    versionNotes,
    runContext,
    policy,
  );
}

/**
 * The widget check read the files and found nothing, and the page shows the
 * cause: the answer leads with that cause, never with "no issue".
 */
function withFoundBeside(
  settled: { result: DiagnosisResult; transcript: string },
  beside: CaseRunResult,
): { result: DiagnosisResult; transcript: string } {
  const { verdict } = settled.result;
  if (verdict.causes.length > 0) return settled;
  const [first] = beside.issues;
  if (!first) return settled;
  const causes = beside.issues.map(
    ({ ruleId, cardPageId, summary, fix, evidence, variant }): Cause => ({
      ruleId: ruleId as RuleId,
      cardPageId: cardPageId ?? settled.result.cardPageId ?? "",
      params: variant ? { variant } : {},
      summary,
      fix,
      evidence,
    }),
  );
  const { nextCheck: _decided, ...rest } = verdict;
  return {
    transcript: `${settled.transcript}\nThe page shows the cause: ${causes.map((c) => `[${c.ruleId}] ${c.summary} Fix: ${c.fix}`).join(" ")}`,
    result: {
      ...settled.result,
      verdict: {
        ...rest,
        status: "cause_found",
        headline: first.summary,
        causes,
      },
    },
  };
}

/** What a case that found nothing says: what is fine, what was not decided and why, and what to do. */
function endingText(caseRun: CaseRunResult): string[] {
  const fine = groupsFine(caseRun.rows);
  const open = caseRun.rows.filter(
    (row) => row.status === "unknown" && caseRun.notChecked.includes(row.label),
  );
  return [
    ...(fine.length > 0 ? [`Checked and fine: ${fine.join(", ")}.`] : []),
    ...open.map(
      (row) =>
        `Not decided: ${row.label}${row.reason ? `. ${row.reason}` : ""}`,
    ),
    `Do this next: ${caseRun.leftToDo ?? ""}`,
  ];
}

/** What the item's own check could not read: still open whatever cause the case names. */
const READS_OPEN: ReadonlySet<NextCheck> = new Set([
  "flagsUnread4x",
  "evidence4x",
  "fileNotRead",
]);

/**
 * The item's own check found no cause and the case did, or the case is what
 * checks the item in this version: the verdict follows the case, so the
 * answer never says both "cause found" and "no cause". The case given is the
 * one shown, with its texts already masked.
 */
function ledByCase(
  settled: { result: DiagnosisResult; transcript: string },
  { status, issues, candidates, noDataReason }: CaseRunResult,
  policy: ReturnType<typeof currentValuePolicy>,
): { result: DiagnosisResult; transcript: string } {
  const { verdict } = settled.result;
  if (status === "no_data" && verdict.nextCheck === "caseOnPage4x") {
    const result = {
      ...settled.result,
      gates: settled.result.gates.filter((g) => g.reason !== "version4x"),
      verdict: {
        ...verdict,
        status: "no_data" as const,
        headline: noDataReason ?? "Apty's files could not be read.",
        nextCheck: noDataReason?.startsWith(NOTHING_PUBLISHED_4X)
          ? ("checkEnvironmentId" as const)
          : ("fixRequest" as const),
      },
    };
    return {
      result,
      transcript: applyResultPrivacy(transcriptOf(result), policy) as string,
    };
  }
  const blocker = hidesTheRest(issues);
  if (
    blocker &&
    verdict.causes.length > 0 &&
    !verdict.causes.some((c) => c.ruleId === blocker.ruleId)
  ) {
    const lead: Cause = {
      ruleId: blocker.ruleId as RuleId,
      cardPageId: blocker.cardPageId ?? "",
      params: {},
      summary: blocker.summary,
      fix: blocker.fix,
      evidence: blocker.evidence,
      asWritten: true,
    };
    const result = {
      ...settled.result,
      verdict: {
        ...verdict,
        headline: lead.summary,
        causes: [lead, ...verdict.causes],
      },
    };
    return {
      result,
      transcript: applyResultPrivacy(transcriptOf(result), policy) as string,
    };
  }
  const byCase = verdict.nextCheck === "caseOnPage4x";
  if (
    verdict.causes.length > 0 ||
    status === "no_data" ||
    !(byCase || verdict.status === "no_cause_in_data" || status === "issues") ||
    verdict.status === "no_data" ||
    settled.result.scan ||
    settled.result.rulesAsked ||
    (verdict.status === "out_of_scope" && !byCase)
  ) {
    return settled;
  }
  const { nextCheck, ...rest } = verdict;
  const kept = (keeps: boolean) =>
    nextCheck && !byCase && keeps ? { nextCheck } : {};
  const lead = {
    issues: {
      ...rest,
      ...kept(
        READS_OPEN.has(nextCheck as NextCheck) ||
          (candidates.length > 0 && nextCheck !== "sendSupport"),
      ),
      status: "cause_found" as const,
      headline: issues[0]?.summary ?? verdict.headline,
    },
    candidates: {
      ...rest,
      ...kept(nextCheck !== "sendSupport"),
      status: "candidates" as const,
      headline: "Nothing certain in the files. These causes are possible:",
    },
    clear: {
      ...(byCase ? rest : verdict),
      status: "no_cause_in_data" as const,
      headline: byCase ? "No cause in the files." : verdict.headline,
    },
  }[status];
  const result = {
    ...settled.result,
    verdict: lead,
    gates: byCase
      ? settled.result.gates.filter((g) => g.reason !== "version4x")
      : settled.result.gates,
  };
  const listed = [...issues, ...candidates].map(
    (c) =>
      `- ${c.kind === "issue" ? "Cause" : "Possible cause"} [${c.ruleId}] ${c.summary}${c.fix ? ` Fix: ${c.fix}` : ""}`,
  );
  return {
    result,
    transcript: [
      applyResultPrivacy(transcriptOf(result), policy) as string,
      ...listed,
    ].join("\n"),
  };
}

/** The check's own answer with the case beside it, kept as the conversation's last case. */
function withCaseRun(
  checked: { result: DiagnosisResult; transcript: string },
  caseRun: CaseRunResult,
  input: string,
  versionNotes: readonly VersionNote[],
  runContext: unknown,
  policy: ReturnType<typeof currentValuePolicy>,
): { result: DiagnosisResult; transcript: string } {
  const conversation = conversationOf(runContext) ?? "";
  const shown =
    checked.result.rulesAsked && !checked.result.excess
      ? withoutLeads(caseRun)
      : caseRun;
  const ended =
    shown.status === "clear" && checked.result.verdict.causes.length === 0;
  const blocker = hidesTheRest(shown.issues);
  const shownCase = applyResultPrivacy(
    {
      ...shown,
      ...(ended ? { leftToDo: leftToDo(shown.symptoms) } : {}),
      ...(blocker ? { hidesTheRest: blocker.summary } : {}),
      question: input.slice(0, 300),
      ...(versionNotes.length > 0 ? { versionNotes: [...versionNotes] } : {}),
    },
    policy,
  ) as CaseRunResult;
  const settled = ledByCase(checked, shownCase, policy);
  rememberCase(conversation, {
    question: shownCase.question ?? "",
    caseRun: shownCase,
  });
  const added = (found: readonly CaseCause[]) =>
    settled === checked
      ? found.filter(
          (c) =>
            !settled.result.verdict.causes.some((k) => k.ruleId === c.ruleId),
        )
      : [];
  const listed = (label: string, found: readonly CaseCause[]) =>
    found.length > 0
      ? [
          `${label}: ${found.map((c) => `[${c.ruleId}] ${c.summary}`).join(" ")}`,
        ]
      : [];
  const notes = versionNotes.map(versionNoteText);
  return {
    result: {
      ...settled.result,
      caseRun: shownCase,
    },
    transcript: [
      ...notes,
      settled.transcript,
      ...listed("Also found", added(shownCase.issues)),
      ...listed("Possible causes", added(shownCase.candidates)),
      ...(ended ? endingText(shownCase) : []),
      ...(shownCase.hidesTheRest
        ? [
            `Fix this first: ${shownCase.hidesTheRest} Until then nothing of Apty shows on this page, so the other causes cannot be seen.`,
          ]
        : []),
    ].join("\n"),
  };
}

const TOOL_KIND: Partial<
  Record<SymptomId, "tooltip" | "launcher" | "validation">
> = {
  "S-TOOLTIP": "tooltip",
  "S-LAUNCHER": "launcher",
  "S-VALIDATION": "validation",
};

/** Runs the route's check pack for the tab: the result as the chat shows it and the transcript the session keeps. */
async function runRoute(
  route: CheckRoute,
  sources: ResponderSources,
  runContext: unknown,
  policy: ReturnType<typeof currentValuePolicy>,
) {
  const trace =
    route.packId === "dapty-conversation" ? createDaptyTrace() : undefined;
  const clientExtensionId = await sources.clientExtensionId();
  const { daptyOf, daptyFilesOf, filesOf } = sources;
  const result = await runPack(
    route,
    clientExtensionId,
    {
      pageUrl: () => sources.pageUrlOf(runContext),
      pageConsole: () => sources.pageConsoleOf(runContext),
      probeElement: sources.elementProbeOf(runContext),
      domHealth: () => sources.domHealthOf(runContext),
      ...(sources.sleep ? { sleep: sources.sleep } : {}),
      ...(route.packId === "element-not-found" && route.kind === "workflow"
        ? { watchSignal: caseSignal(conversationOf(runContext)) }
        : {}),
      ...(daptyOf
        ? {
            dapty: (t?: DaptyTrace) =>
              daptyOf(runContext, clientExtensionId, t),
          }
        : {}),
      ...(daptyFilesOf
        ? {
            daptyFiles: (t?: DaptyTrace) =>
              daptyFilesOf(runContext, clientExtensionId, t),
          }
        : {}),
      ...(sources.page5xOf
        ? {
            selfHosted: async () =>
              (await sources.page5xOf?.(runContext))?.selfHosted,
          }
        : {}),
      ...(filesOf
        ? {
            files: (names: readonly string[]) =>
              filesOf(runContext, clientExtensionId, names),
          }
        : {}),
      ...(sources.ruleResultsOf
        ? {
            ruleResults: async (evidence: ClientEvidence) =>
              sources.ruleResultsOf?.(
                runContext,
                evidence,
                await sources.pageUrlOf(runContext),
              ) ?? evidence,
          }
        : {}),
      ...(sources.userFileOf
        ? {
            userFile: () =>
              sources.userFileOf?.(runContext) ?? Promise.resolve(undefined),
          }
        : {}),
    },
    trace,
  );
  const shown = applyResultPrivacy(result, policy) as DiagnosisResult;
  const siteKey = siteKeyFor(await sources.pageUrlOf(runContext));
  return {
    result: siteKey ? { ...shown, siteKey } : shown,
    transcript: applyResultPrivacy(transcriptOf(shown), policy) as string,
  };
}
