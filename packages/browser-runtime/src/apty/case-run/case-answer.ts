/**
 * The case run beside a check (SE flow WP10): the 4.x workflow symptoms run
 * the WP9 groups through the orchestrator, the 5.x ones the check pack's
 * gates beside the WP8 rows. The case result rides on the check's
 * `DiagnosisResult`, so the chat, the case recorder and the transcript keep
 * working unchanged.
 */

import {
  type AptyVersion,
  CASE_SYMPTOMS,
  type CaseRunResult,
  type CheckGroup,
  type ChecklistRow,
  type SelectorRef,
  type SymptomId,
} from "@apty/agent-core";
import { announcement5x } from "../diagnosis/announcement-5x.js";
import type { Excess, Look, Reported } from "../diagnosis/check-group.js";
import { checklist5x } from "../diagnosis/checklist-5x.js";
import {
  environmentDiff4x,
  environmentDiff5x,
  withEnvironmentDiff,
} from "../diagnosis/environment-diff.js";
import { failedFiles4x, failedFiles5x } from "../diagnosis/failed-files.js";
import { withFrameCoverage4x } from "../diagnosis/frame-coverage.js";
import { withIgnoreDomRegex } from "../diagnosis/ignore-dom.js";
import { kc5x } from "../diagnosis/kc-5x.js";
import { knownDefects5x } from "../diagnosis/known-defects-5x.js";
import { launcher5x } from "../diagnosis/launcher-5x.js";
import { layering5x } from "../diagnosis/layering.js";
import { leftBehind5x } from "../diagnosis/left-behind-5x.js";
import { locale5x, widgetLanguage5x } from "../diagnosis/locale-5x.js";
import { logs5x } from "../diagnosis/logs-5x.js";
import {
  otherApplications4x,
  otherApplications5x,
  withOtherApplications,
} from "../diagnosis/other-applications.js";
import { jsonOf, records, resolveItems, text } from "../diagnosis/pack-kit.js";
import type { PageFacts4x } from "../diagnosis/page-facts-4x.js";
import { pageMatch5x } from "../diagnosis/page-match-5x.js";
import {
  pagePlayers5x,
  type WidgetQuestion,
  widgetPage4x,
  widgetPage5x,
} from "../diagnosis/page-players.js";
import { playerLists5x } from "../diagnosis/player-lists-5x.js";
import { publish5x } from "../diagnosis/publish-5x.js";
import {
  regexOutcomeOf,
  withRegexOutcomes,
  withValidatorRegex,
} from "../diagnosis/regex-outcomes.js";
import { routeChange5x } from "../diagnosis/route-change.js";
import { stepButtons5x } from "../diagnosis/step-buttons.js";
import type { WatchClock } from "../diagnosis/step-watch.js";
import { withStepWatch4x } from "../diagnosis/step-watch-4x.js";
import { theme4x, theme5x } from "../diagnosis/theme-rows.js";
import { tooMuch4x, tooMuch5x } from "../diagnosis/too-much.js";
import { type ToolElement, tooltip5x } from "../diagnosis/tooltip-5x.js";
import type {
  ClientEvidence,
  ContentKind,
  DiagnosisResult,
  GateId,
} from "../diagnosis/types.js";
import { userHistory5x } from "../diagnosis/user-history-5x.js";
import { validation5x } from "../diagnosis/validation-5x.js";
import { widgetList5x } from "../diagnosis/widget-list-5x.js";
import type { PageFacts5x } from "../diagnosis/workflow-5x.js";
import { workflow5x } from "../diagnosis/workflow-5x.js";
import type { Page4xRead, Page4xRequest } from "../probes/page-4x.js";
import type { OpenDialog } from "../probes/page-5x.js";
import type { SalesforceFrame } from "../probes/salesforce-frame.js";
import type { ScriptLookups } from "../probes/script-lookups.js";
import type { WorldReadRequest, WorldReads } from "../probes/world-reads.js";
import {
  applicationScripts5x,
  scriptLookupRefs,
  scripts5x,
  scriptWorldReadRequest,
  userSession5x,
} from "../scripts/scripts-group.js";
import {
  userSessionReads,
  wantsSalesforceFrame,
} from "../scripts/user-session-5x.js";
import {
  flowIdOf,
  GROUPS_4X,
  noData4x,
  page4xRequest,
  pageFacts4x,
  toolElements4x,
} from "./case-4x.js";
import { type CaseGroup, runCase } from "./orchestrator.js";

/** A-10: another application's list file, read with the case's pinned context; undefined when it cannot be read. */
type ReadOtherList = (
  applicationId: string,
  environmentId: string,
  file: string,
) => Promise<unknown>;

export interface CaseRun4xSources {
  /** The check's own answer, already shown above the case. */
  checked?: DiagnosisResult;
  load(names: readonly string[]): Promise<ClientEvidence>;
  readOtherList?: ReadOtherList;
  /** The SE's message, without the item's name. */
  said?: string;
  autoStart?: "maybe" | "no";
  excess?: Excess;
  reported?: Reported;
  look?: Look;
  readPage(request: Page4xRequest): Promise<Page4xRead | undefined>;
  pageUrl?: string;
  mode?: "extension" | "injected";
  /** G4-05: the reader's language as the SE named it. */
  language?: string;
  /** The workflow step the SE named, 1-based. */
  step?: number;
  /** How the stuck-step check waits between looks; by default a real timer. */
  sleep?: (ms: number) => Promise<void>;
  signal?: AbortSignal;
  /** Ends the stuck-step check's watch early, leaving the rest of the case to run; by default `signal`. */
  watchSignal?: AbortSignal;
  onRow?(row: ChecklistRow): void;
  previous?: readonly ChecklistRow[];
  online?: boolean;
  now?: number;
}

const watchClock = ({
  sleep,
  watchSignal,
  signal,
}: CaseRun4xSources): WatchClock => {
  const stop = watchSignal ?? signal;
  return { ...(sleep ? { sleep } : {}), ...(stop ? { signal: stop } : {}) };
};

export async function runCase4x(
  symptoms: readonly SymptomId[],
  query: string | undefined,
  sources: CaseRun4xSources,
): Promise<CaseRunResult> {
  const wanted = symptoms.filter((s) => CASE_SYMPTOMS.has(s));
  return runCase({
    version: "4.x",
    symptoms: wanted,
    ...(query ? { query } : {}),
    ...(sources.step ? { step: sources.step } : {}),
    ...(sources.autoStart ? { autoStart: sources.autoStart } : {}),
    ...(sources.excess ? { excess: sources.excess } : {}),
    ...(sources.reported ? { reported: sources.reported } : {}),
    ...(sources.look ? { look: sources.look } : {}),
    groups: [
      // The other 4.x checks are the groups below; only the logs have none.
      ...(sources.checked?.packId === "logs-and-errors"
        ? [
            packAsGroup({
              ...sources.checked,
              aptyVersion: "4.x",
            }) as CaseGroup<PageFacts4x>,
          ]
        : []),
      ...GROUPS_4X,
      tooMuch4x as CaseGroup<PageFacts4x>,
      otherApplications4x as CaseGroup<PageFacts4x>,
      environmentDiff4x as CaseGroup<PageFacts4x>,
    ],
    load: sources.load,
    itemIdOf: (evidence) => flowIdOf(evidence, query),
    prepare: async (evidence) =>
      withEnvironmentDiff(
        await withOtherApplications(
          await withValidatorRegex(
            await withRegexOutcomes(evidence, sources.pageUrl),
          ),
          {
            version: "4.x",
            pageUrl: sources.pageUrl,
            query,
            symptoms,
            ...(sources.readOtherList
              ? { readList: sources.readOtherList }
              : {}),
          },
        ),
        {
          version: "4.x",
          pageUrl: sources.pageUrl,
          said: sources.said,
          ...(sources.readOtherList ? { readList: sources.readOtherList } : {}),
        },
      ),
    noDataOf: (evidence) => noData4x(evidence, sources.online ?? true, wanted),
    pageOf: async (evidence) => {
      const flowId = flowIdOf(evidence, query);
      const request = page4xRequest(
        evidence,
        flowId,
        toolElements4x(evidence, wanted, query),
        query,
      );
      const read = async (r: Page4xRequest) =>
        withFrameCoverage4x(
          pageFacts4x(await sources.readPage(r), sources.mode),
          evidence,
        );
      const first = await read(request);
      const facts = wanted.includes("S-STEP")
        ? await withStepWatch4x(
            first,
            {
              evidence,
              flowId,
              step: sources.step,
              request,
              read,
              outcomes: (pattern) =>
                regexOutcomeOf(evidence, pattern, first.url ?? ""),
            },
            watchClock(sources),
          )
        : first;
      return sources.language
        ? { ...facts, language: sources.language }
        : facts;
    },
    now: sources.now ?? Date.now(),
    ...(sources.signal ? { signal: sources.signal } : {}),
    ...(sources.onRow ? { onRow: sources.onRow } : {}),
    ...(sources.previous ? { previous: sources.previous } : {}),
  });
}

/**
 * Beside the widget check, which answers S-WIDGET on its own: whether a
 * player runs on the page, which ones, the page's policy, the Client's
 * build, the environment picked and the theme. Undefined when nothing
 * there is wrong.
 */
export async function runWidgetPage(
  version: AptyVersion,
  sources: {
    load: CaseRun4xSources["load"];
    readPage4x(): Promise<Page4xRead | undefined>;
    readPage5x(): Promise<PageFacts5x | undefined>;
    pageUrl?: string;
  },
  question: WidgetQuestion = {},
): Promise<CaseRunResult | undefined> {
  const symptoms: SymptomId[] = ["S-WIDGET"];
  const base = { symptoms, load: sources.load, now: Date.now() };
  const ran =
    version === "4.x"
      ? await runCase<PageFacts4x>({
          ...base,
          version,
          groups: [
            widgetPage4x(question),
            failedFiles4x as CaseGroup<PageFacts4x>,
            theme4x as CaseGroup<PageFacts4x>,
          ],
          prepare: (evidence) => withRegexOutcomes(evidence, sources.pageUrl),
          pageOf: async () => pageFacts4x(await sources.readPage4x()),
        })
      : await runCase<PageFacts5x>({
          ...base,
          version,
          groups: [
            widgetPage5x(question),
            failedFiles5x as CaseGroup<PageFacts5x>,
            theme5x as CaseGroup<PageFacts5x>,
          ],
          pageOf: async () => (await sources.readPage5x()) ?? {},
        });
  return ran.issues.length + ran.candidates.length > 0 ? ran : undefined;
}

/** The rows of the conversation's last case, for "Changed since last check" on Re-check. */
const lastRows = new Map<string, readonly ChecklistRow[]>();

export const previousCaseRows = (conversation: string, key: string) =>
  lastRows.get(`${conversation}\u0000${key}`);

export function rememberCaseRows(
  conversation: string,
  key: string,
  rows: readonly ChecklistRow[],
) {
  if (lastRows.size > 50) lastRows.clear();
  lastRows.set(`${conversation}\u0000${key}`, rows);
}

/**
 * Owner 3b: the kind the SE chose for a question that names two, by
 * conversation and the question as the case keeps it (masked), so Re-check
 * runs that kind again without asking.
 */
const chosenKinds = new Map<string, ContentKind>();

export const chosenKindOf = (conversation: string, question: string) =>
  chosenKinds.get(`${conversation}\u0000${question}`);

export function rememberChosenKind(
  conversation: string,
  question: string,
  kind: ContentKind,
) {
  if (chosenKinds.size > 50) chosenKinds.clear();
  chosenKinds.set(`${conversation}\u0000${question}`, kind);
}

/** The conversation's last case, as shown (masked), for Ask AI anyway (WP12). */
export interface LastCase {
  question: string;
  caseRun: CaseRunResult;
  /** Ask Dapty's outcome, added when it settles (C7). */
  askDapty?: { kind: string };
}

const lastCases = new Map<string, LastCase>();

export const lastCaseOf = (conversation: string) => lastCases.get(conversation);

export function rememberCase(conversation: string, last: LastCase) {
  if (lastCases.size > 50) lastCases.clear();
  lastCases.set(conversation, last);
}

export function rememberCaseAskDapty(
  conversation: string,
  askDapty: NonNullable<LastCase["askDapty"]>,
) {
  const last = lastCases.get(conversation);
  if (last) lastCases.set(conversation, { ...last, askDapty });
}

/** The checklist group a 5.x check's gate belongs to (C6's names). */
const GATE_GROUP: Partial<Record<GateId, CheckGroup>> = {
  data: "Load",
  version: "Load",
  environment: "Load",
  "environment-match": "Load",
  page: "Load",
  flags: "Item",
  published: "Item",
  language: "Item",
  schema: "Item",
  restriction: "Widget",
  "widget-audience": "Widget",
  segments: "Audience",
  "segment-consistency": "Audience",
  "visibility-rule": "Rules",
  "auto-trigger": "Auto-trigger",
  "auto-trigger-rule": "Auto-trigger",
  "auto-trigger-dialog": "Auto-trigger",
  "auto-trigger-frequency": "User history",
  "start-step": "Launch",
  steps: "Steps",
  element: "Element",
  // Session A's WP8 gates (load-5x, launch-5x, step-play-5x, list-5x).
  "load-app-data": "Load",
  "load-theme": "Load",
  "load-locales": "Load",
  permalink: "Launch",
  launcher: "Launch",
  "launch-gate": "Launch",
  "step-timing": "Steps",
  "step-advance": "Steps",
  "step-frames": "Steps",
  "step-split": "Steps",
  "step-element-conditions": "Element",
  "step-screen-token": "Element",
  "list-name": "Item",
  "list-label": "Item",
};

/**
 * A finished check pack as a case group: its gates as rows, its verdict's
 * causes as issues (or candidates when the verdict is "candidates"). It
 * reads no file of its own: the pack already read them.
 * @internal
 */
export function packAsGroup(result: DiagnosisResult): CaseGroup<unknown> {
  const version = result.aptyVersion ?? "5.x";
  const kind = result.verdict.status === "cause_found" ? "issue" : "candidate";
  return {
    id: `pack:${result.packId}`,
    files: () => [],
    run: () => ({
      rows: result.gates.map((gate, index) => ({
        id: `${version}:${gate.ruleId}:${gate.id}:${index}`,
        group: GATE_GROUP[gate.id] ?? "Item",
        label: gate.detail,
        status: gate.status,
        source: gate.source === "client" ? "client" : "agent",
        ruleId: gate.ruleId,
        version,
        ...(gate.evidence.length ? { evidence: gate.evidence } : {}),
        cardPageId: gate.cardPageId,
      })),
      causes:
        result.verdict.status === "cause_found" ||
        result.verdict.status === "candidates"
          ? result.verdict.causes.map((cause) => ({
              ruleId: cause.ruleId,
              condition: "",
              group:
                GATE_GROUP[
                  result.gates.find((g) => g.ruleId === cause.ruleId)?.id ??
                    "published"
                ] ?? "Item",
              kind,
              summary: cause.summary,
              fix: cause.fix,
              evidence: cause.evidence,
              subject: String(cause.params.name ?? cause.params.subject ?? ""),
              cardPageId: cause.cardPageId,
            }))
          : [],
    }),
  };
}

export interface CaseRun5xSources {
  excess?: Excess;
  reported?: Reported;
  look?: Look;
  migrated?: boolean;
  load(names: readonly string[]): Promise<ClientEvidence>;
  readOtherList?: ReadOtherList;
  /** The SE's message, without the item's name. */
  said?: string;
  prepare?(evidence: ClientEvidence): Promise<ClientEvidence>;
  pageUrl?: string;
  mode?: "extension" | "injected";
  onRow?(row: ChecklistRow): void;
  previous?: readonly ChecklistRow[];
  now?: number;
  /** When the page loaded, ms since the epoch (C-5). */
  loadedAt?: number;
  /** Whether the page holds the external user ID app-data names (C-2). */
  pageUser?: "found" | "absent";
  /** The page's augmentation keys and the widget's presence (SCR-10). */
  augmentation?: PageFacts5x["augmentation"];
  widgetPresent?: boolean;
  /** SCR-08: counts the scripts' element lookups on the tab's top frame. */
  readLookups?(refs: SelectorRef[]): Promise<ScriptLookups | undefined>;
  /** SCR-09: looks for the scripts' window paths and storage keys on the tab's top frame. */
  readWorld?(request: WorldReadRequest): Promise<WorldReads | undefined>;
  /** C-6 and C-7: from the player's config on the page. */
  selfHosted?: boolean;
  configHosts?: PageFacts5x["configHosts"];
  /** The browser built-ins the page replaced with its own code. */
  builtIns?: PageFacts5x["builtIns"];
  /** LD5-CSP-*: the page's CSP and the URLs the injected player loads. */
  csp?: PageFacts5x["csp"];
  injectedUrls?: PageFacts5x["injectedUrls"];
  /** ADM5-01: the page's cross-origin frames. */
  frameUrls?: string[];
  /** COEX5-01, FRM5-01: the players on the page. */
  players?: PageFacts5x["players"];
  /** SCR-22/5x: reads the state of the page's `iframe#aptyFrame`. */
  readSalesforceFrame?(): Promise<SalesforceFrame | undefined>;
  /** The probe's answer for the named tooltip's, launcher's or validation's own element. */
  toolElement?: { element: ToolElement; seen: string };
  /** The reader's language as the SE named it: the 5.x widget's own is not readable on the page. */
  language?: string;
  /** A5-04: the ids in the page's Later key, or "unknown" when it was not read. */
  later?: readonly string[] | "unknown";
  /** A5-07: the Apty dialogs whose markers are on the page. */
  openDialogs?: readonly OpenDialog[];
  /** G5-13: the page's `<html lang>`. */
  htmlLang?: string;
  /** SPA5-01: the parts of the address that changed since the page loaded. */
  routeMoved?: PageFacts5x["routeMoved"];
}

/** The 5.x case: the check pack's result beside the WP8 rows it does not hold. */
export async function runCase5x(
  symptoms: readonly SymptomId[],
  query: string | undefined,
  checked: DiagnosisResult,
  sources: CaseRun5xSources,
): Promise<CaseRunResult> {
  const widgetGate = checked.gates.find((g) => g.id === "widget-audience");
  const widgetHidden =
    widgetGate?.status === "fail"
      ? true
      : widgetGate?.status === "unknown"
        ? ("unknown" as const)
        : undefined;
  return runCase<unknown>({
    version: "5.x",
    symptoms: symptoms.filter((s) => CASE_SYMPTOMS.has(s)),
    ...(query ? { query } : {}),
    ...(sources.excess ? { excess: sources.excess } : {}),
    ...(sources.reported ? { reported: sources.reported } : {}),
    ...(sources.look ? { look: sources.look } : {}),
    ...(sources.migrated ? { migrated: true } : {}),
    groups: [
      packAsGroup(checked),
      tooMuch5x as CaseGroup<unknown>,
      leftBehind5x as CaseGroup<unknown>,
      knownDefects5x as CaseGroup<unknown>,
      workflow5x as CaseGroup<unknown>,
      scripts5x as CaseGroup<unknown>,
      applicationScripts5x as CaseGroup<unknown>,
      userSession5x as CaseGroup<unknown>,
      publish5x as CaseGroup<unknown>,
      failedFiles5x as CaseGroup<unknown>,
      tooltip5x as CaseGroup<unknown>,
      launcher5x as CaseGroup<unknown>,
      validation5x as CaseGroup<unknown>,
      announcement5x as CaseGroup<unknown>,
      checklist5x as CaseGroup<unknown>,
      kc5x as CaseGroup<unknown>,
      widgetList5x as CaseGroup<unknown>,
      locale5x as CaseGroup<unknown>,
      routeChange5x as CaseGroup<unknown>,
      userHistory5x as CaseGroup<unknown>,
      theme5x as CaseGroup<unknown>,
      pageMatch5x as CaseGroup<unknown>,
      layering5x as CaseGroup<unknown>,
      stepButtons5x as CaseGroup<unknown>,
      logs5x as CaseGroup<unknown>,
      otherApplications5x as CaseGroup<unknown>,
      environmentDiff5x as CaseGroup<unknown>,
      pagePlayers5x as CaseGroup<unknown>,
      playerLists5x as CaseGroup<unknown>,
    ],
    load: sources.load,
    itemIdOf: (evidence) => {
      if (!query) return undefined;
      const [item, ...others] = resolveItems(
        records(jsonOf(evidence, "workflow.json")),
        query,
      );
      return item && others.length === 0
        ? (text(item.sourceId) ?? text(item.id))
        : undefined;
    },
    prepare: async (evidence) =>
      withEnvironmentDiff(
        await withOtherApplications(
          await withIgnoreDomRegex(
            await withValidatorRegex(
              sources.prepare ? await sources.prepare(evidence) : evidence,
            ),
          ),
          {
            version: "5.x",
            pageUrl: sources.pageUrl,
            query,
            symptoms,
            ...(sources.readOtherList
              ? { readList: sources.readOtherList }
              : {}),
          },
        ),
        {
          version: "5.x",
          pageUrl: sources.pageUrl,
          said: sources.said,
          ...(sources.readOtherList ? { readList: sources.readOtherList } : {}),
        },
      ),
    // Unread logs do not empty a script case whose own files were read.
    noDataOf: (evidence) =>
      checked.verdict.status === "no_data" &&
      !(
        checked.packId === "logs-and-errors" &&
        Object.values(evidence.files).some((file) => file.status === "ok")
      )
        ? checked.verdict.headline
        : undefined,
    pageOf: async (evidence) => {
      // G5-13: the SE's language, else the one the files decide (T5-02, L5-03, the Phase 3 groups).
      const language = widgetLanguage5x(evidence, {
        ...(sources.language ? { language: sources.language } : {}),
        ...(sources.htmlLang ? { htmlLang: sources.htmlLang } : {}),
      }).code;
      const refs = scriptLookupRefs("5.x", evidence, query);
      const scripts = scriptWorldReadRequest("5.x", evidence, query);
      const world = {
        ...scripts,
        main: [...scripts.main, ...userSessionReads(evidence)],
      };
      const [lookups, worldReads, salesforceFrame] = await Promise.all([
        refs.length > 0
          ? sources.readLookups?.(refs).catch(() => undefined)
          : undefined,
        world.isolated.length + world.main.length > 0
          ? sources.readWorld?.(world).catch(() => undefined)
          : undefined,
        wantsSalesforceFrame(evidence)
          ? sources.readSalesforceFrame?.().catch(() => undefined)
          : undefined,
      ]);
      return {
        ...(lookups ? { lookups } : {}),
        ...(worldReads ? { worldReads } : {}),
        ...(salesforceFrame ? { salesforceFrame } : {}),
        ...(sources.pageUrl ? { url: sources.pageUrl } : {}),
        ...(sources.mode ? { mode: sources.mode } : {}),
        ...(widgetHidden !== undefined ? { widgetHidden } : {}),
        ...(sources.toolElement
          ? {
              element: sources.toolElement.element,
              elementSeen: sources.toolElement.seen,
            }
          : {}),
        ...(language ? { language } : {}),
        ...(sources.htmlLang ? { htmlLang: sources.htmlLang } : {}),
        ...(sources.routeMoved ? { routeMoved: sources.routeMoved } : {}),
        ...(sources.later ? { later: sources.later } : {}),
        ...(sources.openDialogs ? { openDialogs: sources.openDialogs } : {}),
        ...(sources.loadedAt ? { loadedAt: sources.loadedAt } : {}),
        ...(sources.pageUser ? { pageUser: sources.pageUser } : {}),
        ...(sources.selfHosted ? { selfHosted: true } : {}),
        ...(sources.configHosts ? { configHosts: sources.configHosts } : {}),
        ...(sources.builtIns ? { builtIns: sources.builtIns } : {}),
        ...(sources.csp ? { csp: sources.csp } : {}),
        ...(sources.injectedUrls ? { injectedUrls: sources.injectedUrls } : {}),
        ...(sources.frameUrls ? { frameUrls: sources.frameUrls } : {}),
        ...(sources.players ? { players: sources.players } : {}),
        ...(sources.augmentation ? { augmentation: sources.augmentation } : {}),
        ...(sources.widgetPresent !== undefined
          ? { widgetPresent: sources.widgetPresent }
          : {}),
      };
    },
    now: sources.now ?? Date.now(),
    ...(sources.onRow ? { onRow: sources.onRow } : {}),
    ...(sources.previous ? { previous: sources.previous } : {}),
  });
}
