import {
  type ApplicationAuditOutcome,
  type ApplicationAuditProgress,
  type ApplicationDiscoveryMode,
  type DeploymentMode,
  type DomHealthAuditOutcome,
  type DomHealthReadinessOptions,
  runApplicationDomHealthAudit,
  runDomHealthAudit,
} from "@apty/browser-runtime";
import type { DomConfigSchema } from "@apty/dom-snapshot";
import { useSyncExternalStore } from "react";
import { acquireTabLock, releaseTabLock } from "./dom-config/tab-lock";

export type DomHealthScope = "page" | "application";
export type DomHealthPhase = "idle" | "running" | "result" | "failed";

/** What the SE chose for DOM Readiness; read only when `domReadinessV2` is on. */
export interface DomReadinessChoices {
  allowReload: boolean;
  deploymentMode: DeploymentMode;
  useProposal: boolean;
}

/** DOM Readiness for one run: present only when `domReadinessV2` is on. */
export interface DomReadinessRun
  extends Partial<
    Pick<
      DomHealthReadinessOptions,
      "baseline" | "baselineSource" | "applicationType"
    >
  > {
  allowReload: boolean;
  deploymentMode: DeploymentMode;
  proposal?: DomConfigSchema;
}

export interface DomHealthState {
  /** The result shown, and what the next check covers. */
  scope: DomHealthScope;
  discoveryMode: ApplicationDiscoveryMode;
  /** The check in progress, if any. */
  running: DomHealthScope | null;
  /** Stop was pressed; the audit ends after the page it is on. */
  stopping: boolean;
  tabId: number | null;
  startedAt: number | null;
  /** The application audit's progress; null for a single page. */
  progress: ApplicationAuditProgress | null;
  pageOutcome: DomHealthAuditOutcome | null;
  appOutcome: ApplicationAuditOutcome | null;
  readinessChoices: DomReadinessChoices;
}

interface DomHealthRunOptions {
  tabId: number;
  ignoredRoots?: readonly string[];
  thresholdOverrides?: Record<string, number>;
  readiness?: DomReadinessRun;
}

type RunResult = "started" | "busy" | "locked";

const INITIAL: DomHealthState = {
  scope: "page",
  discoveryMode: "application-safe",
  running: null,
  stopping: false,
  tabId: null,
  startedAt: null,
  progress: null,
  pageOutcome: null,
  appOutcome: null,
  readinessChoices: {
    allowReload: false,
    deploymentMode: "extension",
    useProposal: false,
  },
};

const readinessOptions = (readiness: DomReadinessRun | undefined) =>
  readiness ? { domReadinessV2: true, readiness } : {};

interface DomHealthDeps {
  checkPage: typeof runDomHealthAudit;
  auditApplication: typeof runApplicationDomHealthAudit;
  now: () => number;
}

/**
 * DOM health's checks and results, outside React: leaving the page or
 * closing the card never cancels a check, and the menu and the job bar
 * read the same state. Only the application audit can be stopped; it
 * stops between pages and keeps what it reached.
 * @internal Exported for tests; the app uses `domHealthStore`.
 */
export function createDomHealthStore(
  deps: DomHealthDeps = {
    checkPage: (tabId, options) => runDomHealthAudit(tabId, options),
    auditApplication: (tabId, options) =>
      runApplicationDomHealthAudit(tabId, options),
    now: () => Date.now(),
  },
) {
  let state = INITIAL;
  let controller: AbortController | null = null;
  const listeners = new Set<() => void>();
  const set = (patch: Partial<DomHealthState>) => {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  };

  function begin(scope: DomHealthScope, tabId: number): RunResult {
    if (state.running) return "busy";
    if (!acquireTabLock(tabId, "dom-health")) return "locked";
    set({
      scope,
      running: scope,
      tabId,
      startedAt: deps.now(),
      progress: null,
    });
    return "started";
  }

  function finish(tabId: number, patch: Partial<DomHealthState>) {
    releaseTabLock(tabId, "dom-health");
    controller = null;
    set({
      ...patch,
      running: null,
      stopping: false,
      startedAt: null,
      progress: null,
    });
  }

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setScope: (scope: DomHealthScope) => set({ scope }),
    setDiscoveryMode: (discoveryMode: ApplicationDiscoveryMode) =>
      set({ discoveryMode }),
    setReadinessChoices: (choices: Partial<DomReadinessChoices>) =>
      set({ readinessChoices: { ...state.readinessChoices, ...choices } }),

    checkPage({
      tabId,
      ignoredRoots,
      thresholdOverrides,
      readiness,
    }: DomHealthRunOptions): RunResult {
      const result = begin("page", tabId);
      if (result !== "started") return result;
      void deps
        .checkPage(tabId, {
          ignoredRoots,
          thresholdOverrides,
          ...readinessOptions(readiness),
        })
        .catch(
          (error: unknown): DomHealthAuditOutcome => ({
            available: false,
            error: String(error),
          }),
        )
        .then((pageOutcome) => finish(tabId, { pageOutcome }));
      return result;
    },

    auditApplication({
      tabId,
      ignoredRoots,
      thresholdOverrides,
      readiness,
    }: DomHealthRunOptions): RunResult {
      const result = begin("application", tabId);
      if (result !== "started") return result;
      controller = new AbortController();
      void deps
        .auditApplication(tabId, {
          discoveryMode: state.discoveryMode,
          ignoredRoots,
          thresholdOverrides,
          ...readinessOptions(readiness),
          signal: controller.signal,
          onProgress: (progress) => set({ progress }),
        })
        .catch(
          (error: unknown): ApplicationAuditOutcome => ({
            available: false,
            error: String(error),
          }),
        )
        .then((appOutcome) => finish(tabId, { appOutcome }));
      return result;
    },

    /** Stops the application audit after the page it is on. */
    stop() {
      if (!controller) return;
      controller.abort();
      set({ stopping: true });
    },
  };
}

export type DomHealthStore = ReturnType<typeof createDomHealthStore>;

export const domHealthStore = createDomHealthStore();

export function useDomHealthState(
  store: DomHealthStore = domHealthStore,
): DomHealthState {
  return useSyncExternalStore(store.subscribe, store.getState);
}

export function domHealthPhase(state: DomHealthState): DomHealthPhase {
  if (state.running) return "running";
  const outcome =
    state.scope === "application" ? state.appOutcome : state.pageOutcome;
  if (!outcome) return "idle";
  return outcome.available ? "result" : "failed";
}
