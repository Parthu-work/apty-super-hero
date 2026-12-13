/**
 * Apty DOM Health / DOM Readiness tool.
 *
 * Thin wrapper around `../apty/dom-health.js`'s `runDomHealthAudit` — the
 * exact same function the side panel's "Check DOM Health" button calls
 * directly (no agent turn involved). Exposing it as a tool too lets the
 * agent run (or explain) the same deterministic audit when asked in chat,
 * e.g. "check DOM health" or "why is the readiness score low" — it must
 * never invent a different score, only report what this tool returns.
 */
import { domReadinessV2Enabled, tool } from "@apty/agent-core";
import { z } from "zod";
import type { DomHealthAuditOutcome } from "../apty/dom-health.js";
import { REDACTED_TITLE } from "../apty/dom-health-redaction.js";
import type {
  DomReadinessOutcome,
  ReadinessScoreResult,
} from "../apty/dom-readiness/index.js";
import {
  DEFAULT_APPLICATION_MAX_PAGES,
  recordToolCall,
  runApplicationDomHealthAudit,
  runDomHealthAudit,
} from "../apty/index.js";
import { loadSettings } from "../runtime/effective-settings.js";
import { loadOrgPolicy } from "../runtime/org-policy.js";
import { gateRiskyAction } from "./approval.js";
import {
  describeTabForMeta,
  describeTabResolutionFailure,
  resolveDiagnosticTab,
  type ToolRunContext,
} from "./tab-utils";

/** The tab as the model may see it: the audit result is already redacted, and the tab title carries the same page context as `pageTitle`. */
function describeTabForReport(tab: chrome.tabs.Tab) {
  return {
    ...describeTabForMeta(tab),
    title: tab.title ? REDACTED_TITLE : null,
  };
}

/** Settings → Troubleshooting: overlays the user added to DOM Health's built-in exclusion list, and Developer tools' threshold overrides. */
async function userAuditSettings(): Promise<{
  ignoredRoots: string[];
  thresholdOverrides: Record<string, number> | undefined;
}> {
  const settings = await loadSettings().catch(() => null);
  return {
    ignoredRoots: settings?.domHealthIgnoredRoots ?? [],
    thresholdOverrides:
      settings?.developerTools === true
        ? settings.domHealthThresholdOverrides
        : undefined,
  };
}

type DeploymentMode = "extension" | "injected";

/** DOM Readiness options when the org policy turns `domReadinessV2` on; nothing otherwise, so the legacy audit runs unchanged. */
async function readinessAuditOptions(
  deploymentMode: DeploymentMode | undefined,
  allowReload: boolean | undefined,
): Promise<
  | {
      domReadinessV2: true;
      readiness: { deploymentMode: DeploymentMode; allowReload: boolean };
    }
  | Record<string, never>
> {
  const enabled = await loadOrgPolicy()
    .then(domReadinessV2Enabled)
    .catch(() => false);
  return enabled
    ? {
        domReadinessV2: true,
        readiness: {
          deploymentMode: deploymentMode ?? "extension",
          allowReload: allowReload === true,
        },
      }
    : {};
}

function scoreSummary(score: ReadinessScoreResult) {
  return {
    score: score.score,
    grade: score.grade,
    quickScan: score.quickScan,
    evidenceState: score.evidenceState,
    analysedElements: score.analysedElements,
    dimensions: Object.fromEntries(
      Object.entries(score.dimensions).map(([id, d]) => [
        id,
        {
          value: d.value,
          numerator: d.numerator,
          denominator: d.denominator,
          ...(d.notMeasured ? { notMeasured: d.notMeasured } : {}),
        },
      ]),
    ),
    gates: score.gates.map((g) => ({
      id: g.id,
      status: g.status,
      count: g.evidence.count,
      affectedStates: g.affectedStates.length,
    })),
    confidence: {
      level: score.confidence.level,
      unmet: score.confidence.unmet,
    },
    effort: {
      hours: score.effort.hours,
      residualElements: score.effort.residualElements,
      gatedStates: score.effort.gatedStates,
      minutesPerElement: score.effort.minutesPerElement,
      minutesPerGate: score.effort.minutesPerGate,
    },
  };
}

/**
 * The DR1 fields the model reports; the full result (thresholds, counters) stays in the side panel and the validation bundle.
 * @internal
 */
export function readinessForTool(readiness: DomReadinessOutcome) {
  if (!readiness.available) return readiness;
  return {
    available: true as const,
    scoreModel: readiness.scoreModel,
    score: readiness.score,
    grade: readiness.grade,
    quickScan: readiness.quickScan,
    uplift: readiness.uplift,
    deploymentMode: readiness.deploymentMode,
    baselineSource: readiness.baselineSource,
    ...(readiness.applicationType
      ? { applicationType: readiness.applicationType }
      : {}),
    baseline: scoreSummary(readiness.baseline),
    ...(readiness.configured
      ? { configured: scoreSummary(readiness.configured) }
      : {}),
    runTypesMeasured: readiness.runTypesMeasured,
    reload: readiness.reload
      ? { runType: readiness.reload.runType, readyMs: readiness.reload.readyMs }
      : null,
    calibration: { source: readiness.calibration.source, provisional: true },
  };
}

function withToolReadiness<T extends object>(result: T): T {
  const readiness = (result as { readiness?: DomReadinessOutcome }).readiness;
  return readiness
    ? ({ ...result, readiness: readinessForTool(readiness) } as T)
    : result;
}

const DEPLOYMENT_MODE = z
  .enum(["extension", "injected"])
  .optional()
  .describe(
    "DOM Readiness: 'extension' (default) or 'injected' (cross-origin frames need Apty's script).",
  );

const ALLOW_RELOAD = z
  .boolean()
  .optional()
  .describe(
    "DOM Readiness: reload once per state for the fresh-document run a grade needs; asks the user first. Default false: a Quick scan.",
  );

const READINESS_DESCRIPTION =
  "With the org policy's domReadinessV2 on, adds `readiness` (model 'dr1', never compared with the legacy score): Baseline and Configured scores, six dimensions, gates G1–G5 (one triggered: grade Blocked), effort, run types measured, provisional calibration. A Quick scan (no allowReload) has score null and grade 'Not assessed'. ";

/** The DOM Health audit of the conversation's tab for the page check, or undefined when no tab resolves. */
export async function tabDomHealthOf(
  runContext: unknown,
): Promise<DomHealthAuditOutcome | undefined> {
  const resolution = await resolveDiagnosticTab({
    context: runContext,
  } as ToolRunContext);
  if (!resolution.ok) return undefined;
  return runDomHealthAudit(
    resolution.tab.id as number,
    await userAuditSettings(),
  );
}

/** @internal */
export const runDomHealthAuditTool = tool({
  name: "run_dom_health_audit",
  description:
    "Run an explicit Apty DOM Readiness audit of the CURRENT PAGE ONLY in the current tab: takes three DOM snapshots over a few seconds, simulates Apty-style element-selection (candidate generation, live uniqueness/target-identity verification, ignore/partial/contextual recovery, cross-snapshot stability, 9-point hit testing), and returns a deterministic 0-100 Apty DOM Readiness Score with a confidence level, manual-selector-dependency estimate, evidence-backed risks, and recommendations. " +
    "This score is calculated by code, not by you — always report the score, confidence, metrics, risks, and recommendations exactly as returned; never calculate your own score or invent metrics/evidence that aren't in the result. " +
    "Use this when asked to check DOM health/readiness for the page the user is currently on, or to explain why a readiness score is low — call it again to get a fresh, current result rather than guessing. " +
    "For 'the whole application'/'across pages' requests, use run_application_dom_health_audit instead — this tool never claims application-wide coverage. " +
    "Independent of Apty Client/Studio/Service-Worker state — it only reads the page's own DOM, so it works even when those integrations are unavailable. " +
    READINESS_DESCRIPTION,
  parameters: z.object({
    deploymentMode: DEPLOYMENT_MODE,
    allowReload: ALLOW_RELOAD,
  }),
  execute: async (input, context) => {
    recordToolCall(
      (context as ToolRunContext)?.context?.conversationId,
      "run_dom_health_audit",
      input ?? {},
    );
    const resolution = await resolveDiagnosticTab(context as ToolRunContext);
    if (!resolution.ok) {
      return {
        available: false,
        status: describeTabResolutionFailure(resolution.code),
      };
    }
    const tab = resolution.tab;
    const readiness = await readinessAuditOptions(
      input?.deploymentMode,
      input?.allowReload,
    );
    const run = async () => {
      const result = await runDomHealthAudit(tab.id as number, {
        ...(await userAuditSettings()),
        ...readiness,
      });
      return {
        ...withToolReadiness(result),
        meta: { tab: describeTabForReport(tab) },
      };
    };
    if (!("readiness" in readiness) || !readiness.readiness.allowReload) {
      return run();
    }
    return gateRiskyAction(
      (context as ToolRunContext)?.context?.conversationId,
      "run_dom_health_audit",
      `DOM Readiness: reload this tab once (${tab.url ? new URL(tab.url).origin : "this page"}) to check that stored selectors survive a fresh page load. Unsaved input on the page is lost.`,
      tab.url,
      run,
      { tabId: tab.id, grantName: "run_dom_health_audit:reload" },
    );
  },
});

/** @internal */
export const runApplicationDomHealthAuditTool = tool({
  name: "run_application_dom_health_audit",
  description:
    "Run an application-wide Apty DOM Readiness audit starting from the current tab's page, with an EXPLICIT discoveryMode you must choose (see that parameter) — it never silently defaults to the deepest/most-invasive option. " +
    "By default ('application-safe'): discovers other same-origin pages via real <a href> links already in the DOM (never by clicking anything), navigates to each safe one in turn, audits every page with the same deterministic pipeline as run_dom_health_audit, and aggregates an element-weighted application score (never a blind average of per-page scores). " +
    "Returns an explicit page/state inventory (audited/failed/skipped-unsafe/skipped-cross-origin/skipped-duplicate/not-discovered/not-explored/not-explored-by-mode/explored-no-new-state) and a coverage percentage — the result's `scope` is only ever 'application' when 2+ states were actually audited; a single-state result reports scope 'page' even though this tool was called. " +
    "When the result's `evidenceState` is `INCOMPLETE_EVIDENCE`, `score` is null and the grade is NOT_ASSESSED — real application states/navigation candidates were left unexplored, a crawl limit left work queued, or a backtracking restoration failed, so no score could honestly stand for the application; report that, never call the application 'healthy' or the audit 'complete', and never invent a score. " +
    "This can take up to a few minutes and will navigate the user's active tab away from its current page through several pages/states — only call this when the user clearly wants application-wide/multi-page coverage, not for a single-page check (use run_dom_health_audit for that). " +
    "Destructive-looking links/controls (delete/logout/submit/pay/...) are always skipped regardless of discoveryMode. " +
    "The score, coverage, risks, and recommendations are calculated by code, not by you — report them exactly as returned. " +
    "`readiness` is as in run_dom_health_audit, across the audited states; with allowReload each state is visited again for its fresh-document run.",
  parameters: z.object({
    maxPages: z
      .number()
      .int()
      .min(1)
      .max(30)
      .optional()
      .describe("Maximum number of pages to audit (default 15)."),
    discoveryMode: z
      .enum(["page", "application-safe", "application-deep"])
      .optional()
      .describe(
        "How far this run is allowed to explore beyond the current page/state — never silently defaults to the deepest option. " +
          "'page': audit ONLY the current page/state — no navigation, no clicking, nothing else visited. " +
          "'application-safe' (default): discover other same-origin pages via real <a href> links only, and DETECT (never click) menu/tab/tree-style controls with no real href — reported as not-explored-by-mode, which does not count against coverage. " +
          "'application-deep': additionally CLICKS detected safe navigation controls to explore same-URL, menu-driven application states — a real click on the live application; only use this when the user has explicitly asked for deeper same-URL/menu-driven exploration.",
      ),
    deploymentMode: DEPLOYMENT_MODE,
    allowReload: ALLOW_RELOAD,
  }),
  execute: async (input, context) => {
    recordToolCall(
      (context as ToolRunContext)?.context?.conversationId,
      "run_application_dom_health_audit",
      input,
    );
    const resolution = await resolveDiagnosticTab(context as ToolRunContext);
    if (!resolution.ok) {
      return {
        available: false,
        status: describeTabResolutionFailure(resolution.code),
      };
    }
    const tab = resolution.tab;
    const readiness = await readinessAuditOptions(
      input.deploymentMode,
      input.allowReload,
    );
    const reloads = "readiness" in readiness && readiness.readiness.allowReload;
    const run = async () => {
      const result = await runApplicationDomHealthAudit(tab.id as number, {
        maxPages: input.maxPages,
        discoveryMode: input.discoveryMode,
        ...(await userAuditSettings()),
        ...readiness,
      });
      return {
        ...withToolReadiness(result),
        meta: { tab: describeTabForReport(tab) },
      };
    };
    if (input.discoveryMode === "page" && !reloads) return run();

    // Both application modes take the user's tab through other pages; the
    // clicking one asks every run, the link-only one may be remembered.
    const deep = input.discoveryMode === "application-deep";
    const pageLimit = input.maxPages ?? DEFAULT_APPLICATION_MAX_PAGES;
    const site = tab.url ? new URL(tab.url).origin : "this application";
    return gateRiskyAction(
      (context as ToolRunContext)?.context?.conversationId,
      "run_application_dom_health_audit",
      (input.discoveryMode === "page"
        ? `DOM Readiness: reload this page on ${site} once to check that stored selectors survive a fresh load.`
        : deep
          ? `DOM Health in application-deep mode: click navigation controls on ${site} and visit up to ${pageLimit} pages or states. Destructive-looking controls are skipped.`
          : `DOM Health in application-safe mode: open up to ${pageLimit} pages on ${site} by following its links, in this tab. Nothing is clicked; destructive-looking links are skipped.`) +
        (reloads && input.discoveryMode !== "page"
          ? " Each state is loaded a second time for DOM Readiness."
          : ""),
      tab.url,
      run,
      {
        tabId: tab.id,
        rememberable: !deep,
        // A remembered link-only approval must never cover a crawl that also
        // reloads every state, so a reloading run is remembered separately.
        ...(reloads && !deep
          ? {
              grantName:
                input.discoveryMode === "page"
                  ? "run_application_dom_health_audit:reload"
                  : "run_application_dom_health_audit:safe+reload",
            }
          : {}),
      },
    );
  },
});

export const domHealthTools = [
  runDomHealthAuditTool,
  runApplicationDomHealthAuditTool,
];
