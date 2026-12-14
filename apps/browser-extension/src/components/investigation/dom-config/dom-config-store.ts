/**
 * DOM Config's run state, outside React so a run survives leaving its
 * page. The held capture is also kept on the device (KB-RAG K26, D-DOM1,
 * which changes D12) so it can be resumed after the panel or the browser
 * closed; see capture-keeper.ts. One capture is
 * held: the crawl's, and the manual and imported
 * pages added to it; the report is always the analysis of that capture.
 * The crawl's tab is fixed when it starts; switching tabs never redirects
 * it.
 */
import {
  baselineConfig,
  buildPageCapture,
  buildReportFromCapture,
  captureCurrentState,
  currentPathStart,
  DOM_CONFIG_DEFAULT_MAX_PAGES,
  DOM_CONFIG_DEFAULT_MAX_TOTAL_MS,
  DOM_CONFIG_DEFAULT_RUNS_PER_STATE,
  DOM_CONFIG_LIMITS,
  type DomConfigApplicationCapture,
  type DomConfigCaptureOutcome,
  type DomConfigCaptureProgress,
  type DomConfigImportedRun,
  type DomConfigPathRecording,
  type DomConfigPathRecordingOptions,
  type DomConfigRecordingView,
  type DomConfigReport,
  type DomConfigReportOptions,
  type DomConfigRun,
  type DomConfigRunLabel,
  type DomProfileImportError,
  minimiseCapture,
  runDomConfigCapture,
  startPathRecording,
} from "@apty/browser-runtime/apty/dom-config/index";
import {
  chromeSweepDeps,
  type DriftBaseline,
  type DriftResult,
  driftBaseline,
  runDriftCheck,
  runVerifySweep,
  type SweepDeps,
  type SweepProgress,
  type SweepResult,
  type SweepState,
  sweepStatesFor,
  verificationCandidates,
  withVerification,
  withVerificationSkipped,
} from "@apty/browser-runtime/apty/dom-verify/index";
import type { DomConfigSchema } from "@apty/dom-snapshot";
import { useSyncExternalStore } from "react";
import {
  type NavigationOrigin,
  navigationStore,
} from "../../../state/navigation-store";
import {
  browserCaptureKeeper,
  type CaptureKeeper,
  type KeptCapture,
  randomSalt,
} from "./capture-keeper";
import type { DomConfigBaseline, RuleChoices } from "./copy-format";
import { acquireTabLock, releaseTabLock } from "./tab-lock";

export type DomConfigScope = "page" | "application-safe" | "application-deep";

export interface DomConfigStartOptions {
  scope: DomConfigScope;
  runsPerState: 2 | 3 | 4;
  probe: boolean;
  maxPages: number;
  maxMinutes: number;
}

const DEFAULT_START_OPTIONS: DomConfigStartOptions = {
  scope: "application-safe",
  runsPerState: DOM_CONFIG_DEFAULT_RUNS_PER_STATE as 2,
  probe: true,
  maxPages: DOM_CONFIG_DEFAULT_MAX_PAGES,
  maxMinutes: DOM_CONFIG_DEFAULT_MAX_TOTAL_MS / 60_000,
};

type DomConfigPhase = "idle" | "running" | "stopping" | "report" | "failed";

export type RunChipState =
  | "pending"
  | "running"
  | "done"
  | "mismatch"
  | "failed";

export type PageOrigin = "crawl" | "manual" | "import";

export interface PageRow {
  key: string;
  /** The URL shape for a crawled page, the SE's name otherwise. */
  label: string;
  origin: PageOrigin;
  runs: { label: DomConfigRunLabel; state: RunChipState }[];
  elementCount: number | null;
  status: DomConfigReport["pages"][number]["status"] | null;
}

type CapturingProgress = Extract<
  DomConfigCaptureProgress,
  { phase: "capturing" }
>;

export type CompletedCapture = Extract<
  DomConfigCaptureOutcome,
  { available: true }
>;

export type CoverageMarks = NonNullable<DomConfigReportOptions["coverage"]>;
export type CoverageKey = DomConfigReport["coverage"]["items"][number]["key"];
export type CoverageMark = NonNullable<CoverageMarks[CoverageKey]>;

export type ManualCaptureResult =
  | {
      ok: true;
      pageLabel: string;
      runCount: number;
      /** Other pages holding a run of the same state. */
      duplicates: string[];
    }
  | { ok: false; error: string };

export interface ImportResult {
  pageLabel: string;
  added: number;
  /** Valid runs left out because the page reached the run limit. */
  dropped: number;
  errors: { run: number; error: DomProfileImportError }[];
}

/**
 * The SE's clicks from a start screen to the page they capture next
 * (`startPathRecording`): live while recording, then held until Capture
 * attaches it to the page, or the SE discards it.
 */
export interface PathRecordingState {
  status: "idle" | "starting" | "recording" | "stopped";
  tabId: number | null;
  view: DomConfigRecordingView | null;
  error: string | null;
}

const IDLE_RECORDING: PathRecordingState = {
  status: "idle",
  tabId: null,
  view: null,
  error: null,
};

/** A verify sweep or a drift check, which navigate the crawl's tab. */
export interface BackgroundCheck<T> {
  phase: "idle" | "running" | "done" | "failed";
  progress: SweepProgress | null;
  result: T | null;
  error: string | null;
}

const IDLE_CHECK = {
  phase: "idle",
  progress: null,
  result: null,
  error: null,
} as const;

export interface DomConfigState {
  phase: DomConfigPhase;
  tabId: number | null;
  options: DomConfigStartOptions;
  rows: PageRow[];
  current: DomConfigCaptureProgress | null;
  /** The last crawl's own result; null when the capture holds no crawl. */
  outcome: CompletedCapture | null;
  capture: DomConfigApplicationCapture | null;
  /** The SE's coverage statements; the engine does not verify them. */
  coverageMarks: CoverageMarks;
  report: DomConfigReport | null;
  error: string | null;
  /** A manual capture is reading the tab. */
  capturing: boolean;
  manualResult: ManualCaptureResult | null;
  importResult: ImportResult | null;
  /** Set by "Capture another run" until manual capture takes the page name. */
  captureRequest: { pageName: string } | null;
  /** Explicit include/exclude choices, by rule id. */
  ruleChoices: Record<string, boolean>;
  includeReview: boolean;
  includeRecordSpecific: boolean;
  /** When the crawl started, while it runs. */
  startedAt: number | null;
  /** The last page the crawl captured, kept while it discovers or revisits between pages. */
  lastCapture: CapturingProgress | null;
  /** How long the held crawl took; null when the capture holds no crawl. */
  crawlMs: number | null;
  /** The options the held crawl ran with; null when the capture holds no crawl. */
  crawlOptions: DomConfigStartOptions | null;
  /** The last Export or Copy all of the results held now; null until one. */
  exportedAt: number | null;
  /** A capture kept on the device that can be resumed (K26, C1); null when none, or once resumed. */
  kept: { savedAt: string; pages: number } | null;
  /** DOM Config v2 (org policy `domReadinessV2`): verification, export v2 and drift. */
  v2Enabled: boolean;
  /** D-DR5: the SE skips the verify sweep; every rule stays not verified. */
  skipVerification: boolean;
  /** "Import tenant DOM config": over the preset, the Baseline for planning, verification, the merge preview and DOM Readiness. */
  tenantConfig: DomConfigSchema | null;
  /** The application's type in Apty (`WORKDAY`): its preset is under the Baseline. */
  applicationType: string | null;
  verify: BackgroundCheck<SweepResult>;
  /** The verified proposal's selections, kept with the capture for "Check for drift". */
  driftBaseline: DriftBaseline | null;
  drift: BackgroundCheck<DriftResult>;
  pathRecording: PathRecordingState;
}

type StartResult = "started" | "busy" | "locked" | "confirm";

const INITIAL: DomConfigState = {
  phase: "idle",
  tabId: null,
  options: DEFAULT_START_OPTIONS,
  rows: [],
  current: null,
  outcome: null,
  capture: null,
  coverageMarks: {},
  report: null,
  error: null,
  capturing: false,
  manualResult: null,
  importResult: null,
  captureRequest: null,
  ruleChoices: {},
  includeReview: false,
  includeRecordSpecific: false,
  startedAt: null,
  lastCapture: null,
  crawlMs: null,
  crawlOptions: null,
  exportedAt: null,
  kept: null,
  v2Enabled: false,
  skipVerification: false,
  tenantConfig: null,
  applicationType: null,
  verify: IDLE_CHECK,
  driftBaseline: null,
  drift: IDLE_CHECK,
  pathRecording: IDLE_RECORDING,
};

/** Settings that outlive a capture: a new crawl or Clear results keeps them. */
function lasting(state: DomConfigState): Partial<DomConfigState> {
  return {
    options: state.options,
    v2Enabled: state.v2Enabled,
    skipVerification: state.skipVerification,
    tenantConfig: state.tenantConfig,
    applicationType: state.applicationType,
  };
}

/** The report as shown and exported: the analysis with the sweep's verification when v2 is on. */
function decorate(
  report: DomConfigReport,
  state: Pick<DomConfigState, "v2Enabled" | "skipVerification" | "verify">,
): DomConfigReport {
  if (!state.v2Enabled) return report;
  if (state.skipVerification) return withVerificationSkipped(report);
  return state.verify.result
    ? withVerification(report, state.verify.result)
    : report;
}

function baselineOf(state: DomConfigState): DomConfigBaseline {
  return baselineConfig({
    tenant: state.tenantConfig,
    applicationType: state.applicationType,
  });
}

/** What decides which rules are exported: verification and the SE's ticks with v2, the review and record switches before it. */
export function ruleChoicesOf(state: DomConfigState): RuleChoices {
  return {
    ruleChoices: state.ruleChoices,
    includeReview: state.includeReview,
    includeRecordSpecific: state.includeRecordSpecific,
    v2: state.v2Enabled ? { baseline: baselineOf(state) } : null,
  };
}

function sweepStates(state: DomConfigState): SweepState[] {
  return sweepStatesFor(state.capture, state.outcome?.states);
}

function runLabelsFor(count: number): DomConfigRunLabel[] {
  return Array.from({ length: count }, (_, i) =>
    i === 0 ? "initial" : i === 1 ? "after-reload" : "repeat",
  );
}

function progressRows(
  rows: PageRow[],
  progress: DomConfigCaptureProgress,
): PageRow[] {
  if (progress.phase !== "capturing") return rows;
  const index = progress.stateIndex - 1;
  const next = rows.map((row, i) =>
    i < index
      ? {
          ...row,
          runs: row.runs.map((run) =>
            run.state === "pending" ? run : { ...run, state: "done" as const },
          ),
        }
      : row,
  );
  const labels = runLabelsFor(progress.runCount);
  next[index] = {
    key: String(progress.stateIndex),
    label: progress.urlShape,
    origin: "crawl",
    elementCount: null,
    status: null,
    runs: labels.map((label, i) => ({
      label,
      state:
        i + 1 < progress.runIndex
          ? "done"
          : i + 1 === progress.runIndex
            ? "running"
            : "pending",
    })),
  };
  return next;
}

function chip(run: DomConfigRun): PageRow["runs"][number] {
  return {
    label: run.meta.label,
    state: run.meta.stateMismatch ? "mismatch" : "done",
  };
}

/** A row per held page. A crawled page keeps the crawl's chips, failed runs included; runs added later follow. */
function pageRows(
  capture: DomConfigApplicationCapture,
  outcome: CompletedCapture | null,
  report: DomConfigReport,
): PageRow[] {
  const summaries = new Map(report.pages.map((p) => [p.pageId, p]));
  const visits = new Map(outcome?.states.map((v) => [v.pageId, v]));
  return capture.pages.map((page) => {
    const summary = summaries.get(page.pageId);
    const counts = (summary?.runs ?? []).map((r) => r.elementCount);
    const visit = visits.get(page.pageId);
    return {
      key: page.pageId,
      label: page.label,
      origin: page.origin ?? "crawl",
      elementCount: counts.length ? Math.max(...counts) : null,
      status: summary?.status ?? null,
      runs: [
        ...(visit?.runs.map(chip) ?? []),
        ...(visit?.failedRuns.map((run) => ({
          label: run.runLabel,
          state: "failed" as const,
        })) ?? []),
        ...page.runs.slice(visit?.runs.length ?? 0).map(chip),
      ],
    };
  });
}

/** Pages captured by hand or imported, which a new crawl would discard. */
export function holdsAddedPages(
  capture: DomConfigApplicationCapture | null,
): boolean {
  return Boolean(
    capture?.pages.some(
      (page) => page.origin === "manual" || page.origin === "import",
    ),
  );
}

function uniqueId(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base} (${n})`)) n++;
  return `${base} (${n})`;
}

export function createDomConfigStore({
  keeper: givenKeeper,
  sweepDeps = chromeSweepDeps,
  salt = randomSalt,
  recordPath = startPathRecording,
  pathStart = currentPathStart,
}: {
  keeper?: CaptureKeeper;
  sweepDeps?: (tabId: number, ignoredRoots: readonly string[]) => SweepDeps;
  salt?: () => string;
  recordPath?: (
    options: DomConfigPathRecordingOptions,
  ) => Promise<DomConfigPathRecording>;
  pathStart?: typeof currentPathStart;
} = {}) {
  let state = INITIAL;
  /** The analysis of the held capture, before verification is applied. */
  let analysis: DomConfigReport | null = null;
  let controller: AbortController | null = null;
  let recording: DomConfigPathRecording | null = null;
  let keeperInstance = givenKeeper;
  const keeper = () => {
    keeperInstance ??= browserCaptureKeeper();
    return keeperInstance;
  };
  let loaded: KeptCapture | undefined;
  const listeners = new Set<() => void>();
  /** Keeps the held capture on the device whenever it or the marks change. */
  const persist = (previous: DomConfigState) => {
    if (
      !state.capture ||
      state.phase !== "report" ||
      (previous.capture === state.capture &&
        previous.coverageMarks === state.coverageMarks &&
        previous.driftBaseline === state.driftBaseline)
    ) {
      return;
    }
    void keeper()
      .save({
        capture: state.capture,
        outcome: state.outcome,
        coverageMarks: state.coverageMarks,
        crawlMs: state.crawlMs,
        crawlOptions: state.crawlOptions,
        drift: state.driftBaseline,
      })
      .catch(() => undefined);
  };
  const set = (patch: Partial<DomConfigState>) => {
    const previous = state;
    state = { ...state, ...patch };
    persist(previous);
    for (const listener of listeners) listener();
  };
  const busy = () =>
    state.phase === "running" ||
    state.phase === "stopping" ||
    state.capturing ||
    state.verify.phase === "running" ||
    state.drift.phase === "running" ||
    state.pathRecording.status === "starting" ||
    state.pathRecording.status === "recording";
  /** Stops recording and holds the path for the next Capture. */
  const stopRecording = async () => {
    const active = recording;
    if (!active || state.pathRecording.status !== "recording") return;
    recording = null;
    const view = await active.stop();
    set({ pathRecording: { ...state.pathRecording, status: "stopped", view } });
  };
  /** Holds `report` as the analysis and shows it decorated with `patch`'s verification state. */
  const shown = (
    report: DomConfigReport,
    patch: Partial<DomConfigState> = {},
  ): DomConfigReport => {
    analysis = report;
    return decorate(report, { ...state, ...patch });
  };
  /** Re-decorates the held analysis after the verification state changed. */
  const redecorate = (patch: Partial<DomConfigState>) =>
    set({
      ...patch,
      exportedAt: null,
      ...(analysis
        ? { report: decorate(analysis, { ...state, ...patch }) }
        : {}),
    });
  const analyze = (
    capture: DomConfigApplicationCapture,
    ignoredRoots: readonly string[],
    coverage: CoverageMarks = state.coverageMarks,
    applicationType: string | null = state.applicationType,
  ) =>
    buildReportFromCapture(capture, {
      ignoredRoots,
      coverage,
      ...(applicationType ? { applicationType } : {}),
    }).report;
  /** Runs added to a resumed capture are minimised with its salt, so their values pair with the kept runs. */
  const sameShape = (capture: DomConfigApplicationCapture) =>
    capture.minimised
      ? minimiseCapture(capture, { salt: capture.minimised.salt })
      : capture;
  const hold = (
    capture: DomConfigApplicationCapture,
    report: DomConfigReport,
    outcome: CompletedCapture | null = state.outcome,
  ): Partial<DomConfigState> => ({
    phase: "report",
    current: null,
    error: null,
    startedAt: null,
    lastCapture: null,
    exportedAt: null,
    outcome,
    capture,
    verify: IDLE_CHECK,
    drift: IDLE_CHECK,
    report: shown(report, { verify: IDLE_CHECK }),
    rows: pageRows(capture, outcome, report),
  });

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setOptions: (options: Partial<DomConfigStartOptions>) =>
      set({ options: { ...state.options, ...options } }),
    setRuleChoice: (ruleId: string, included: boolean) =>
      set({
        ruleChoices: { ...state.ruleChoices, [ruleId]: included },
        exportedAt: null,
      }),
    setIncludeReview: (includeReview: boolean) =>
      set({ includeReview, exportedAt: null }),
    setIncludeRecordSpecific: (includeRecordSpecific: boolean) =>
      set({ includeRecordSpecific, exportedAt: null }),

    /** "confirm" when the capture holds manual or imported pages and `replace` was not given. */
    async start(
      tabId: number,
      ignoredRoots: readonly string[] = [],
      { replace = false }: { replace?: boolean } = {},
    ): Promise<StartResult> {
      if (busy()) return "busy";
      if (!replace && holdsAddedPages(state.capture)) return "confirm";
      if (!acquireTabLock(tabId, "dom-config")) return "locked";
      controller = new AbortController();
      const { options } = state;
      analysis = null;
      set({
        ...INITIAL,
        ...lasting(state),
        options,
        phase: "running",
        tabId,
        startedAt: Date.now(),
      });
      let outcome: DomConfigCaptureOutcome;
      try {
        outcome = await runDomConfigCapture(tabId, {
          discoveryMode:
            options.scope === "application-deep"
              ? "application-deep"
              : "application-safe",
          maxPages: options.scope === "page" ? 1 : options.maxPages,
          maxTotalMs: options.maxMinutes * 60_000,
          runsPerState: options.runsPerState,
          probe: options.probe,
          ignoredRoots,
          report: {
            ignoredRoots,
            ...(state.applicationType
              ? { applicationType: state.applicationType }
              : {}),
          },
          signal: controller.signal,
          onProgress: (progress) =>
            set({
              current: progress,
              ...(progress.phase === "capturing"
                ? { lastCapture: progress }
                : {}),
              rows: progressRows(state.rows, progress),
            }),
        });
      } catch (error) {
        outcome = {
          available: false,
          error: error instanceof Error ? error.message : String(error),
        };
      } finally {
        controller = null;
        releaseTabLock(tabId, "dom-config");
      }
      const crawlMs = Date.now() - (state.startedAt ?? Date.now());
      if (outcome.available) {
        // The crawl analyzed its capture with these options and no marks.
        set({
          ...hold(outcome.capture, outcome.report, outcome),
          crawlMs,
          crawlOptions: options,
        });
      } else {
        set({
          phase: "failed",
          current: null,
          startedAt: null,
          lastCapture: null,
          error: outcome.error,
        });
      }
      return "started";
    },

    stop() {
      if (state.phase !== "running" || !controller) return;
      controller.abort();
      set({ phase: "stopping" });
    },

    /** Analyzes again with today's ignored roots; the rules may change, so their verification is dropped. */
    rerun(ignoredRoots: readonly string[] = []) {
      if (!state.capture || busy()) return;
      set({
        report: shown(analyze(state.capture, ignoredRoots), {
          verify: IDLE_CHECK,
        }),
        verify: IDLE_CHECK,
        exportedAt: null,
      });
    },

    /** Adds a run of the tab as it is now; never navigates, clicks or reloads. */
    async captureCurrent(
      tabId: number,
      input: { pageName: string; runLabel: DomConfigRunLabel; probe: boolean },
      ignoredRoots: readonly string[] = [],
    ): Promise<"captured" | "failed" | "busy" | "locked"> {
      if (state.pathRecording.status === "recording") await stopRecording();
      if (busy()) return "busy";
      if (!acquireTabLock(tabId, "dom-config")) return "locked";
      set({ capturing: true, manualResult: null });
      let outcome: Awaited<ReturnType<typeof captureCurrentState>>;
      try {
        outcome = await captureCurrentState(tabId, {
          ...(state.capture ? { capture: state.capture } : {}),
          pageName: input.pageName,
          runLabel: input.runLabel,
          probe: input.probe,
          ignoredRoots,
        });
      } catch (error) {
        outcome = {
          available: false,
          error: error instanceof Error ? error.message : String(error),
        };
      } finally {
        releaseTabLock(tabId, "dom-config");
      }
      if (!outcome.available) {
        set({
          capturing: false,
          manualResult: { ok: false, error: outcome.error },
        });
        return "failed";
      }
      const { pageId, warnings } = outcome;
      const path =
        state.pathRecording.status === "stopped" &&
        state.pathRecording.tabId === tabId
          ? state.pathRecording.view?.path
          : undefined;
      const shaped = sameShape(outcome.capture);
      const capture = path
        ? {
            ...shaped,
            pages: shaped.pages.map((p) =>
              p.pageId === pageId ? { ...p, recordedPath: path } : p,
            ),
          }
        : shaped;
      const labels = new Map(capture.pages.map((p) => [p.pageId, p.label]));
      const page = capture.pages.find((p) => p.pageId === pageId);
      set({
        ...hold(capture, analyze(capture, ignoredRoots)),
        capturing: false,
        ...(path ? { pathRecording: IDLE_RECORDING } : {}),
        manualResult: {
          ok: true,
          pageLabel: page?.label ?? pageId,
          runCount: page?.runs.length ?? 0,
          duplicates: warnings.flatMap((w) =>
            w.pageIds.map((id) => labels.get(id) ?? id),
          ),
        },
      });
      return "captured";
    },

    /** Adds pasted or loaded profiles as runs of one page; a page of the same name gets them appended, up to the run limit. */
    importPage(
      input: { pageName: string; runs: DomConfigImportedRun[] },
      ignoredRoots: readonly string[] = [],
      applicationName = "application",
    ): ImportResult | null {
      const pageName = input.pageName.trim();
      if (!pageName || busy()) return null;
      const previous = state.capture ?? { applicationName, pages: [] };
      const existing = previous.pages.find((p) => p.label === pageName);
      const pageId =
        existing?.pageId ??
        uniqueId(pageName, new Set(previous.pages.map((p) => p.pageId)));
      const built = buildPageCapture(
        { pageId, label: pageName, runs: input.runs },
        ignoredRoots,
      );
      const room =
        DOM_CONFIG_LIMITS.maxRunsPerPage - (existing?.runs.length ?? 0);
      const valid = built.page?.runs ?? [];
      const runs = valid.slice(0, Math.max(0, room));
      const result: ImportResult = {
        pageLabel: pageName,
        added: runs.length,
        dropped: valid.length - runs.length,
        errors: built.errors,
      };
      if (runs.length === 0) {
        set({ importResult: result });
        return result;
      }
      const page = existing
        ? { ...existing, runs: [...existing.runs, ...runs] }
        : { pageId, label: pageName, runs, origin: "import" as const };
      const capture = sameShape({
        ...previous,
        pages: existing
          ? previous.pages.map((p) => (p === existing ? page : p))
          : [...previous.pages, page],
      });
      set({
        ...hold(capture, analyze(capture, ignoredRoots)),
        importResult: result,
      });
      return result;
    },

    setCoverageMark(
      key: CoverageKey,
      mark: CoverageMark | null,
      ignoredRoots: readonly string[] = [],
    ) {
      const { [key]: _previous, ...rest } = state.coverageMarks;
      const coverageMarks = mark ? { ...rest, [key]: mark } : rest;
      set({
        coverageMarks,
        exportedAt: null,
        ...(state.capture
          ? {
              report: shown(
                analyze(state.capture, ignoredRoots, coverageMarks),
              ),
            }
          : {}),
      });
    },

    /** After a successful Export or Copy all. */
    /** Starts recording the SE's clicks on the tab's current screen; nothing is clicked or typed for them. */
    async startRecording(
      tabId: number,
      ignoredRoots: readonly string[] = [],
    ): Promise<"recording" | "failed" | "busy"> {
      if (busy()) return "busy";
      set({
        pathRecording: { ...IDLE_RECORDING, status: "starting", tabId },
      });
      try {
        const started = await recordPath({
          tabId,
          salt: salt(),
          ignoredRoots,
          onChange: (view) => {
            if (recording !== started) return;
            set({ pathRecording: { ...state.pathRecording, view } });
          },
        });
        recording = started;
        set({
          pathRecording: {
            status: "recording",
            tabId,
            view: started.view(),
            error: null,
          },
        });
        return "recording";
      } catch (error) {
        set({
          pathRecording: {
            ...IDLE_RECORDING,
            error: error instanceof Error ? error.message : String(error),
          },
        });
        return "failed";
      }
    },

    stopRecording,

    /** Stops recording, or drops the held path, keeping nothing of it. */
    async cancelRecording() {
      const active = recording;
      recording = null;
      set({ pathRecording: IDLE_RECORDING });
      await active?.stop();
    },

    /** Removes a page's recorded path. */
    removePath(pageId: string) {
      if (!state.capture || busy()) return;
      set({
        capture: {
          ...state.capture,
          pages: state.capture.pages.map((page) => {
            if (page.pageId !== pageId) return page;
            const { recordedPath: _removed, ...rest } = page;
            return rest;
          }),
        },
      });
    },

    /**
     * Points a page's recorded path at the tab's URL as its start, only
     * while the tab shows the screen the recording started on: a kept path
     * keeps only its start's origin and path.
     */
    async setPathStart(
      tabId: number,
      pageId: string,
      ignoredRoots: readonly string[] = [],
    ): Promise<"set" | "different" | "busy"> {
      const path = state.capture?.pages.find(
        (p) => p.pageId === pageId,
      )?.recordedPath;
      if (!path || busy()) return "busy";
      const startUrl = await pathStart(
        tabId,
        path.startFingerprint,
        ignoredRoots,
      );
      if (!startUrl || !state.capture) return "different";
      set({
        capture: {
          ...state.capture,
          pages: state.capture.pages.map((p) =>
            p.pageId === pageId && p.recordedPath
              ? { ...p, recordedPath: { ...p.recordedPath, startUrl } }
              : p,
          ),
        },
      });
      return "set";
    },

    markExported() {
      if (state.report) set({ exportedAt: Date.now() });
    },

    /** "Capture another run": opens manual capture with the page's name. */
    requestCapture(pageName: string) {
      set({ captureRequest: { pageName } });
    },
    clearCaptureRequest() {
      if (state.captureRequest) set({ captureRequest: null });
    },

    clear() {
      if (busy()) return;
      loaded = undefined;
      analysis = null;
      void keeper()
        .discard()
        .catch(() => undefined);
      set({ ...INITIAL, ...lasting(state) });
    },

    /** From the org policy; off hides verification, drift and export v2, and exports as before. */
    setV2Enabled(v2Enabled: boolean) {
      if (state.v2Enabled !== v2Enabled) redecorate({ v2Enabled });
    },
    setSkipVerification(skipVerification: boolean) {
      if (state.skipVerification !== skipVerification) {
        redecorate({ skipVerification });
      }
    },
    /** A new Baseline makes the last sweep's verdicts stale. */
    setTenantConfig(tenantConfig: DomConfigSchema | null) {
      if (busy()) return;
      redecorate({ tenantConfig, verify: IDLE_CHECK });
    },
    /** The preset's attribute priority is kept in the proposal, so the held capture is analyzed again; its verdicts are stale. */
    setApplicationType(
      applicationType: string | null,
      ignoredRoots: readonly string[] = [],
    ) {
      if (busy() || applicationType === state.applicationType) return;
      if (!state.capture) {
        redecorate({ applicationType, verify: IDLE_CHECK });
        return;
      }
      set({
        applicationType,
        verify: IDLE_CHECK,
        exportedAt: null,
        report: shown(
          analyze(
            state.capture,
            ignoredRoots,
            state.coverageMarks,
            applicationType,
          ),
          { applicationType, verify: IDLE_CHECK },
        ),
      });
    },

    /** The verify sweep (design 5.3): two fresh visits per reachable state (by URL or by click path), then rule selection. Navigates and clicks in the crawl's tab. */
    async verify(
      tabId: number,
      ignoredRoots: readonly string[] = [],
    ): Promise<"verified" | "failed" | "busy" | "locked" | "off"> {
      if (!state.v2Enabled || state.skipVerification || !analysis) {
        return "off";
      }
      if (busy()) return "busy";
      if (!acquireTabLock(tabId, "dom-config")) return "locked";
      controller = new AbortController();
      const states = sweepStates(state);
      const sweepSalt = salt();
      set({ verify: { ...IDLE_CHECK, phase: "running" } });
      try {
        const result = await runVerifySweep(sweepDeps(tabId, ignoredRoots), {
          candidates: verificationCandidates(analysis),
          baseline: baselineOf(state).schema,
          states,
          salt: sweepSalt,
          ignoredRoots,
          signal: controller.signal,
          onProgress: (progress) =>
            set({ verify: { ...state.verify, progress } }),
        });
        const verify = {
          phase: "done",
          progress: null,
          result,
          error: null,
        } as const;
        redecorate({
          verify,
          ...(result.configured.length
            ? {
                driftBaseline: driftBaseline(
                  result.configured,
                  states,
                  sweepSalt,
                ),
              }
            : {}),
        });
        return "verified";
      } catch (error) {
        set({
          verify: {
            ...IDLE_CHECK,
            phase: "failed",
            error: error instanceof Error ? error.message : String(error),
          },
        });
        return "failed";
      } finally {
        controller = null;
        releaseTabLock(tabId, "dom-config");
      }
    },

    /** V4: replays the kept Configured selections on today's release; navigates the tab. */
    async checkDrift(
      tabId: number,
      ignoredRoots: readonly string[] = [],
    ): Promise<"checked" | "failed" | "busy" | "locked" | "off"> {
      const baseline = state.driftBaseline;
      if (!state.v2Enabled || !baseline) return "off";
      if (busy()) return "busy";
      if (!acquireTabLock(tabId, "dom-config")) return "locked";
      controller = new AbortController();
      set({ drift: { ...IDLE_CHECK, phase: "running" } });
      try {
        const result = await runDriftCheck(
          sweepDeps(tabId, ignoredRoots),
          baseline,
          { signal: controller.signal },
        );
        set({ drift: { phase: "done", progress: null, result, error: null } });
        return "checked";
      } catch (error) {
        set({
          drift: {
            ...IDLE_CHECK,
            phase: "failed",
            error: error instanceof Error ? error.message : String(error),
          },
        });
        return "failed";
      } finally {
        controller = null;
        releaseTabLock(tabId, "dom-config");
      }
    },

    /** Stops a running verify sweep or drift check after the state it is in. */
    stopCheck() {
      if (state.verify.phase === "running" || state.drift.phase === "running") {
        controller?.abort();
      }
    },

    /** Looks for a capture kept on the device; offered only while nothing is held. */
    async checkKept() {
      if (state.capture || busy()) return;
      loaded = await keeper()
        .load()
        .catch(() => undefined);
      if (state.capture || busy()) return;
      set({
        kept: loaded
          ? { savedAt: loaded.savedAt, pages: loaded.capture.pages.length }
          : null,
      });
    },

    /** Holds the kept capture again, analyzed with today's ignored roots. */
    resume(ignoredRoots: readonly string[] = []) {
      if (!loaded || busy() || state.capture) return;
      const kept = loaded;
      const built = buildReportFromCapture(kept.capture, {
        ignoredRoots,
        coverage: kept.coverageMarks,
      });
      set({
        ...hold(
          kept.capture,
          built.report,
          kept.outcome
            ? { ...kept.outcome, capture: kept.capture, ...built }
            : null,
        ),
        coverageMarks: kept.coverageMarks,
        crawlMs: kept.crawlMs,
        crawlOptions: kept.crawlOptions,
        driftBaseline: kept.drift ?? null,
        kept: null,
      });
    },

    /** Discard capture: deletes the kept capture without resuming it. */
    async discardKept() {
      loaded = undefined;
      set({ kept: null });
      await keeper()
        .discard()
        .catch(() => undefined);
    },
  };
}

export type DomConfigStore = ReturnType<typeof createDomConfigStore>;

export const domConfigStore = createDomConfigStore();

export function useDomConfigState(
  store: DomConfigStore = domConfigStore,
): DomConfigState {
  return useSyncExternalStore(store.subscribe, store.getState);
}

/** Opens the DOM config page. */
export function openDomConfigPage(origin?: NavigationOrigin): void {
  navigationStore.openPage("dom-config", origin);
}
