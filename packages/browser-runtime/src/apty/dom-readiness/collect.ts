/**
 * DOM Readiness (DR1) collection in the browser (design, sections 3–4,
 * FIXES-DR1 S4): R0 in every application frame under the Baseline (and
 * Baseline + proposal), then, only when the SE allows the tab to reload,
 * a reload whose freshness is proven from each frame's own navigation
 * facts, frames found again by frame key (never by a stale `frameId`) and
 * every stored selection replayed. Without a fresh document the result is
 * a Quick scan: no grade.
 */
import {
  type DomConfigSchema,
  domConfigSchema,
  mergeDomConfig,
  type NavigationFacts,
  type ReadinessCaptureCounters,
  type ReadinessCaptureResult,
  type ReadinessFrameConfig,
  type ReadinessFrameFacts,
  type ReadinessReplayResult,
} from "@apty/dom-snapshot";
import { classifyRun, type RunType } from "../dom-evidence/run-types.js";
import {
  type FrameInventoryEntry,
  frameKeysByFrameId,
  resolveFrameKey,
} from "../frame-audit.js";
import { urlTemplate } from "../frame-identity.js";
import {
  type AuditFrame,
  type FrameAccessibilitySummary,
  getFrameTree,
  sendFrameMessage,
} from "../frame-tree.js";
import { waitForDomStable, waitForTabLoad } from "../page-navigation.js";
import { headerPoliciesOfTab } from "../probes/page-csp.js";
import type { RouteKeyConfidence } from "../route-key.js";
import { fnv1a } from "../state-fingerprint.js";
import {
  buildReadinessInputs,
  type ReadinessFrameEvidence,
  type ReadinessReplayRun,
  type ReadinessStateEvidence,
} from "./adapter.js";
import { SYNTHETIC_CALIBRATION } from "./calibration.js";
import { DEFAULT_APTY_SCRIPT_HOST, readinessCspFact } from "./csp.js";
import { computeBaselineConfigured } from "./score.js";
import {
  DEFAULT_READINESS_THRESHOLDS,
  READINESS_THRESHOLDS,
  type ThresholdSource,
} from "./thresholds.js";
import type {
  BaselineConfiguredResult,
  CspFact,
  DeploymentMode,
  RunTypesMeasuredRow,
} from "./types.js";

export const BASELINE_CAPTURE_ID = "baseline";
export const CONFIGURED_CAPTURE_ID = "configured";

const FRAME_MESSAGE_TIMEOUT_MS = 15_000;
const RELOAD_TIMEOUT_MS = 20_000;
const DEFAULT_SALT = "dom-readiness";

/** A frame to collect from, by its id in this load and its identity across loads. */
export interface ReadinessFrameTarget {
  frameId: number;
  frameKey: string;
  url: string;
}

export interface DomReadinessAuditOptions {
  /** The SE allowed the tab to reload: the only way to a fresh-document run, D1 and a grade. */
  allowReload: boolean;
  /** Default `extension`. */
  deploymentMode?: DeploymentMode;
  /** DOM Config's proposal (overrides on the Baseline); scored as Configured. */
  proposal?: DomConfigSchema;
  /** The Baseline: the application type's preset with the tenant's config over it; default the 5.x defaults. */
  baseline?: DomConfigSchema;
  /** Where `baseline` came from; default `tenant` when one is given. */
  baselineSource?: ReadinessBaselineSource;
  /** The application type code whose preset is under the Baseline (`WORKDAY`). */
  applicationType?: string;
  ignoredRoots?: readonly string[];
  /** The SE says the application is used in several locales (D6 λ). */
  multiLocale?: boolean;
  /** Salt for every hash in the frames; the same salt across the runs compared. */
  salt?: string;
  /** Default `DEFAULT_APTY_SCRIPT_HOST`. */
  aptyScriptHost?: string;
  /** Frame origins that carry Apty's script (injected mode). */
  aptyScriptOrigins?: readonly string[];
  /** The application frames a DOM Health capture already identified; enumerated here otherwise. */
  frames?: readonly ReadinessFrameTarget[];
  frameAccessibility?: FrameAccessibilitySummary;
  maxElementsPerFrame?: number;
  maxHitTestsPerFrame?: number;
  /** Clock for timings only (reported, never scored or gated). */
  now?: () => number;
}

export interface ReadinessStateCounters extends ReadinessCaptureCounters {
  stateKey: string;
}

export interface ReadinessThresholdInEffect {
  id: string;
  value: number;
  verified: boolean;
  source: ThresholdSource;
}

export interface ReadinessReloadOutcome {
  runType: RunType;
  reason?: string;
  readyMs: number;
  replayErrors: {
    frameNotFound: number;
    frameAmbiguous: number;
    failed: number;
  };
}

export type ReadinessBaselineSource =
  | "apty-default"
  | "preset"
  | "tenant"
  | "preset+tenant";

export interface DomReadinessResult extends BaselineConfiguredResult {
  quickScan: boolean;
  deploymentMode: DeploymentMode;
  allowReload: boolean;
  baselineSource: ReadinessBaselineSource;
  applicationType?: string;
  proposalScored: boolean;
  runTypesMeasured: RunTypesMeasuredRow[];
  counters: ReadinessStateCounters[];
  /** Wall-clock milliseconds, reported only. */
  timings: { captureMs: number; reloadMs: number | null; totalMs: number };
  frames: { captured: number; failed: number };
  reload: ReadinessReloadOutcome | null;
  csp: CspFact;
  thresholds: ReadinessThresholdInEffect[];
  calibration: { source: ThresholdSource; corpusVersion: string };
  compileIssues: string[];
}

/** What DOM Health's callers choose about DOM Readiness when `domReadinessV2` is on. */
export type DomHealthReadinessOptions = Pick<
  DomReadinessAuditOptions,
  | "allowReload"
  | "deploymentMode"
  | "proposal"
  | "baseline"
  | "baselineSource"
  | "applicationType"
  | "multiLocale"
  | "aptyScriptHost"
  | "aptyScriptOrigins"
>;

export type DomReadinessOutcome =
  | ({ available: true } & DomReadinessResult)
  | { available: false; error: string };

/** The Baseline, and Baseline + proposal when given, as the frames compile them. */
export function readinessConfigs(
  baseline: DomConfigSchema | undefined,
  proposal: DomConfigSchema | undefined,
): ReadinessFrameConfig[] {
  const baselineSchema = baseline ?? domConfigSchema();
  return [
    { id: BASELINE_CAPTURE_ID, schema: baselineSchema },
    ...(proposal
      ? [
          {
            id: CONFIGURED_CAPTURE_ID,
            schema: mergeDomConfig(baselineSchema, proposal),
            overrides: proposal,
          },
        ]
      : []),
  ];
}

export function thresholdsInEffect(): ReadinessThresholdInEffect[] {
  return READINESS_THRESHOLDS.map((entry) => ({
    id: entry.id,
    value: DEFAULT_READINESS_THRESHOLDS[entry.id],
    verified: entry.verified,
    source: entry.source,
  }));
}

function originOf(url: string): string | null {
  try {
    const origin = new URL(url).origin;
    return origin === "null" ? null : origin;
  } catch {
    return null;
  }
}

/** Application frames of a DOM Health capture that answered it. */
export function framesFromInventory(
  inventory: readonly FrameInventoryEntry[],
  frameTree: readonly AuditFrame[],
): ReadinessFrameTarget[] {
  const urls = new Map(frameTree.map((frame) => [frame.frameId, frame.url]));
  return inventory
    .filter(
      (entry) => entry.role === "application" && entry.status === "captured",
    )
    .map((entry) => ({
      frameId: entry.frameId,
      frameKey: entry.key,
      url: urls.get(entry.frameId) ?? "",
    }));
}

/** Every loaded frame of the tab, keyed; used when no DOM Health capture identified the application frames. */
export async function listReadinessFrames(
  tabId: number,
  ignoredRoots: readonly string[] = [],
): Promise<ReadinessFrameTarget[]> {
  const frameTree = await getFrameTree(tabId);
  if (!frameTree) return [];
  const keys = await frameKeysByFrameId(tabId, ignoredRoots);
  return frameTree
    .filter((frame) => !frame.errorOccurred && !frame.isAboutBlank)
    .map((frame) => ({
      frameId: frame.frameId,
      frameKey: keys.get(frame.frameId) ?? `frameId:${frame.frameId}`,
      url: frame.url,
    }));
}

interface FrameCapture {
  target: ReadinessFrameTarget;
  capture: ReadinessCaptureResult;
  facts?: ReadinessFrameFacts;
}

interface StateCollection {
  frames: FrameCapture[];
  failed: number;
  compileIssues: string[];
  cspMeta: string | null;
}

async function captureFrames(
  tabId: number,
  targets: readonly ReadinessFrameTarget[],
  configs: ReadinessFrameConfig[],
  options: DomReadinessAuditOptions,
  salt: string,
): Promise<StateCollection> {
  const frames: FrameCapture[] = [];
  const compileIssues = new Set<string>();
  let failed = 0;
  let cspMeta: string | null = null;
  for (const target of targets) {
    const context = {
      salt,
      frameKey: target.frameKey,
      ignoredRoots: options.ignoredRoots ?? [],
    };
    const captured = await sendFrameMessage<ReadinessCaptureResult>(
      tabId,
      target.frameId,
      {
        request: "dom-verify-capture",
        ...context,
        configs,
        ...(options.maxElementsPerFrame
          ? { maxElements: options.maxElementsPerFrame }
          : {}),
      },
      FRAME_MESSAGE_TIMEOUT_MS,
    );
    if (!captured.success || !captured.data) {
      failed++;
      continue;
    }
    for (const [id, issues] of Object.entries(captured.data.compileIssues)) {
      for (const issue of issues) compileIssues.add(`${id}:${issue}`);
    }
    const facts = await sendFrameMessage<ReadinessFrameFacts>(
      tabId,
      target.frameId,
      {
        request: "dom-readiness-frame-facts",
        ...context,
        ...(options.maxHitTestsPerFrame
          ? { maxHitTests: options.maxHitTestsPerFrame }
          : {}),
      },
      FRAME_MESSAGE_TIMEOUT_MS,
    );
    if (target.frameId === 0) cspMeta = facts.data?.cspMeta ?? null;
    frames.push({
      target,
      capture: captured.data,
      ...(facts.success && facts.data ? { facts: facts.data } : {}),
    });
  }
  return { frames, failed, compileIssues: [...compileIssues], cspMeta };
}

interface ReplayCollection {
  byFrameKey: Map<string, ReadinessReplayRun>;
  runType: RunType;
  reason?: string;
  replayErrors: ReadinessReloadOutcome["replayErrors"];
}

/** Each frame found again by its key, its stored selections replayed, and the run type its own navigation facts prove. */
async function replayFrames(
  tabId: number,
  frames: readonly FrameCapture[],
  options: DomReadinessAuditOptions,
  salt: string,
): Promise<ReplayCollection> {
  const byFrameKey = new Map<string, ReadinessReplayRun>();
  const replayErrors = { frameNotFound: 0, frameAmbiguous: 0, failed: 0 };
  const classifications: Array<{ runType: RunType; reason?: string }> = [];
  for (const { target, capture } of frames) {
    const resolved = await resolveFrameKey(
      tabId,
      target.frameKey,
      options.ignoredRoots ?? [],
    );
    if (resolved.frameId === null) {
      if (resolved.reason === "frame-ambiguous") replayErrors.frameAmbiguous++;
      else replayErrors.frameNotFound++;
      continue;
    }
    const replay = await sendFrameMessage<ReadinessReplayResult>(
      tabId,
      resolved.frameId,
      {
        request: "dom-verify-replay",
        salt,
        frameKey: target.frameKey,
        ignoredRoots: options.ignoredRoots ?? [],
        stored: capture.selections,
      },
      FRAME_MESSAGE_TIMEOUT_MS,
    );
    if (!replay.success || !replay.data) {
      replayErrors.failed++;
      continue;
    }
    const classification = classifyRun(
      "fresh-document",
      capture.navigationFacts as NavigationFacts,
      replay.data.navigationFacts,
    );
    classifications.push(classification);
    byFrameKey.set(target.frameKey, {
      runType: classification.runType,
      result: replay.data,
    });
  }
  const fresh = classifications.find((c) => c.runType === "fresh-document");
  const first = fresh ?? classifications[0];
  return {
    byFrameKey,
    runType: first?.runType ?? "repeat",
    ...(first?.reason ? { reason: first.reason } : {}),
    replayErrors,
  };
}

async function reloadAndSettle(tabId: number): Promise<void> {
  const loaded = waitForTabLoad(tabId, RELOAD_TIMEOUT_MS);
  await chrome.tabs.reload(tabId);
  await loaded;
  await waitForDomStable(tabId);
}

function sumCounters(
  stateKey: string,
  frames: readonly FrameCapture[],
): ReadinessStateCounters {
  return frames.reduce<ReadinessStateCounters>(
    (sum, { capture }) => ({
      stateKey,
      elementsWalked: sum.elementsWalked + capture.counters.elementsWalked,
      selectorComputations:
        sum.selectorComputations + capture.counters.selectorComputations,
      configsChecked: sum.configsChecked + capture.counters.configsChecked,
    }),
    { stateKey, elementsWalked: 0, selectorComputations: 0, configsChecked: 0 },
  );
}

function isCrossOrigin(url: string, topOrigin: string | null): boolean {
  const origin = originOf(url);
  return origin !== null && topOrigin !== null && origin !== topOrigin;
}

export interface ReadinessStateContext {
  /** The page's URL, for the state key and which frames are cross-origin. */
  url: string;
  stateKey?: string;
  urlTemplate?: string;
  /** Default `high`: a single page is told apart by its URL template alone. */
  routeConfidence?: RouteKeyConfidence;
  mergedWithAnother?: boolean;
  frames: readonly ReadinessFrameTarget[];
  /** A fresh visit to this state (a reload, or the crawl's revisit); absent for a Quick scan. */
  freshVisit?: () => Promise<void>;
}

export interface ReadinessStateCollection {
  state: ReadinessStateEvidence;
  counters: ReadinessStateCounters;
  captureMs: number;
  reloadMs: number | null;
  framesCaptured: number;
  framesFailed: number;
  reload: ReadinessReloadOutcome | null;
  cspMeta: string | null;
  compileIssues: string[];
}

/** One state: R0 in each frame, then, when a fresh visit is allowed, the replay on the new document. Null when no frame answered. */
export async function collectReadinessState(
  tabId: number,
  context: ReadinessStateContext,
  options: DomReadinessAuditOptions,
): Promise<ReadinessStateCollection | null> {
  const now = options.now ?? (() => Date.now());
  const salt = options.salt ?? DEFAULT_SALT;
  const startedAt = now();
  const configs = readinessConfigs(options.baseline, options.proposal);
  const collection = await captureFrames(
    tabId,
    context.frames,
    configs,
    options,
    salt,
  );
  const captureMs = now() - startedAt;
  if (collection.frames.length === 0) return null;

  let reload: ReadinessReloadOutcome | null = null;
  let replays: ReplayCollection | null = null;
  let reloadMs: number | null = null;
  if (context.freshVisit) {
    const reloadStart = now();
    await context.freshVisit();
    const readyMs = now() - reloadStart;
    replays = await replayFrames(tabId, collection.frames, options, salt);
    reloadMs = now() - reloadStart;
    reload = {
      runType: replays.runType,
      ...(replays.reason ? { reason: replays.reason } : {}),
      readyMs,
      replayErrors: replays.replayErrors,
    };
  }

  const topOrigin = originOf(context.url);
  const aptyOrigins = new Set(options.aptyScriptOrigins ?? []);
  const template = context.urlTemplate ?? urlTemplate(context.url).template;
  const stateKey = context.stateKey ?? (template || "page");
  const frames: ReadinessFrameEvidence[] = collection.frames.map(
    ({ target, capture, facts }) => {
      const replay = replays?.byFrameKey.get(target.frameKey);
      return {
        frameKey: target.frameKey,
        crossOrigin: isCrossOrigin(target.url, topOrigin),
        hasAptyScript: aptyOrigins.has(originOf(target.url) ?? ""),
        capture,
        replays: replay ? [replay] : [],
        ...(facts ? { facts } : {}),
      };
    },
  );
  return {
    state: {
      stateKey,
      urlTemplate: template || stateKey,
      routeConfidence: context.routeConfidence ?? "high",
      mergedWithAnother: context.mergedWithAnother ?? false,
      runTypes: ["initial", ...(reload ? [reload.runType] : [])],
      readyMsSamples:
        reload && reload.runType !== "repeat" ? [reload.readyMs] : [],
      busyNonIgnorableCount: 0,
      frames,
    },
    counters: sumCounters(stateKey, collection.frames),
    captureMs,
    reloadMs,
    framesCaptured: collection.frames.length,
    framesFailed: collection.failed,
    reload,
    cspMeta: collection.cspMeta,
    compileIssues: collection.compileIssues,
  };
}

/** Score the states collected; the CSP comes from the tab's header policies and the first state's meta policy. */
export async function scoreReadinessStates(
  tabId: number,
  collections: readonly ReadinessStateCollection[],
  options: DomReadinessAuditOptions & { startedAt: number },
): Promise<DomReadinessResult> {
  const now = options.now ?? (() => Date.now());
  const deploymentMode = options.deploymentMode ?? "extension";
  const csp = readinessCspFact(
    await headerPoliciesOfTab(tabId),
    collections[0]?.cspMeta ?? null,
    options.aptyScriptHost ?? DEFAULT_APTY_SCRIPT_HOST,
  );
  const framesFailed = collections.reduce((n, c) => n + c.framesFailed, 0);
  const inputs = buildReadinessInputs(
    collections.map((c) => c.state),
    {
      baselineId: BASELINE_CAPTURE_ID,
      ...(options.proposal ? { configuredId: CONFIGURED_CAPTURE_ID } : {}),
      deploymentMode,
      multiLocale: options.multiLocale ?? false,
      csp,
      ...(options.frameAccessibility
        ? { frames: options.frameAccessibility }
        : {}),
      partial: framesFailed > 0,
    },
  );
  const scored = computeBaselineConfigured(inputs.baseline, inputs.configured);
  const reloads = collections
    .map((c) => c.reload)
    .filter((r): r is ReadinessReloadOutcome => r !== null);
  const reloadMs = collections.reduce<number | null>(
    (sum, c) => (c.reloadMs === null ? sum : (sum ?? 0) + c.reloadMs),
    null,
  );
  return {
    ...scored,
    quickScan: scored.baseline.quickScan,
    deploymentMode,
    allowReload: options.allowReload,
    baselineSource: options.baseline
      ? (options.baselineSource ?? "tenant")
      : "apty-default",
    ...(options.baseline && options.applicationType
      ? { applicationType: options.applicationType }
      : {}),
    proposalScored: Boolean(options.proposal),
    runTypesMeasured: scored.baseline.runTypesMeasured,
    counters: collections.map((c) => c.counters),
    timings: {
      captureMs: collections.reduce((n, c) => n + c.captureMs, 0),
      reloadMs,
      totalMs: now() - options.startedAt,
    },
    frames: {
      captured: collections.reduce((n, c) => n + c.framesCaptured, 0),
      failed: framesFailed,
    },
    reload: reloads[0] ?? null,
    csp,
    thresholds: thresholdsInEffect(),
    calibration: {
      source: SYNTHETIC_CALIBRATION.source,
      corpusVersion: SYNTHETIC_CALIBRATION.corpusVersion,
    },
    compileIssues: [...new Set(collections.flatMap((c) => c.compileIssues))],
  };
}

/** Element keys carry frame keys, which can be text (a frame title): only their hashes leave the service worker. */
export function readinessForOutput(
  result: DomReadinessResult,
): DomReadinessResult {
  const hashKeys = (score: DomReadinessResult["baseline"]) => ({
    ...score,
    effort: {
      ...score.effort,
      perState: score.effort.perState.map((entry) => ({
        ...entry,
        residualElements: entry.residualElements.map((key) => fnv1a(key)),
      })),
    },
  });
  return {
    ...result,
    baseline: hashKeys(result.baseline),
    ...(result.configured ? { configured: hashKeys(result.configured) } : {}),
  };
}

/**
 * DOM Readiness of the tab's current page. Never throws; a tab that cannot
 * be inspected is `available: false`. Hit tests scroll each control into
 * view (the window's position is put back); with `allowReload` the tab is
 * reloaded once.
 */
export async function runDomReadinessAudit(
  tabId: number,
  options: DomReadinessAuditOptions,
): Promise<DomReadinessOutcome> {
  const now = options.now ?? (() => Date.now());
  const startedAt = now();
  let tab: chrome.tabs.Tab;
  try {
    tab = await chrome.tabs.get(tabId);
  } catch {
    return { available: false, error: "The target tab could not be found." };
  }
  const frames =
    options.frames ?? (await listReadinessFrames(tabId, options.ignoredRoots));
  const collection = await collectReadinessState(
    tabId,
    {
      url: tab.url ?? "",
      frames,
      ...(options.allowReload
        ? { freshVisit: () => reloadAndSettle(tabId) }
        : {}),
    },
    options,
  );
  if (!collection) {
    return {
      available: false,
      error: "No application frame answered the DOM Readiness capture.",
    };
  }
  return {
    available: true,
    ...(await scoreReadinessStates(tabId, [collection], {
      ...options,
      startedAt,
    })),
  };
}
