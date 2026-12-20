/**
 * WP17 platform rows for the 5.x workflow symptoms (Block B-3), apty-dap
 * @3f3adba unless a row says `a2d73e67` (first released in 5.2.4: `rc-5.2.4`
 * contains it, `rc-5.2.3` does not; owner B8):
 *
 * - C-6: a self-hosted player (`isSelfHosted` in its config) keeps the
 *   user's preferences in the browser's storage, never in
 *   `users/{id}.json` (`main-content-script/cdn/cdn-reader-api.service.ts:52-62,83-88`),
 *   registers no session tracker (`session-tracker/ioc.ts:16-19`), sends no
 *   analytics (`analytics/analytics.service.ts:97-99`) and forces the AI
 *   assistant off (`cdn/cdn.service.ts:193-206`@42f03ec6), so the rows that read the
 *   user's file say "?".
 * - C-7: the Extension-mode player may fetch only `https://*.apty.ai/*`
 *   (`apps/player/wxt.config.ts:86`); its background reads every content
 *   file and the user's preferences from `contentURL`, saves them to
 *   `storageURL` and posts widget chat to `aiBackendURL`
 *   (`background/messaging/background-script-ipc.service.ts:98-192`), so a
 *   host outside it answers only with CORS. A self-hosted build's host
 *   permissions are the customer's own hosts instead
 *   (`core-service/src/dap/asset-downloads/asset-downloads.service.ts:307-311`@42f03ec6), so
 *   those hosts are reachable (A-25).
 * - C-18: app-data.json's `domConfig` and `widgetConfig.workflow` settings
 *   that change how steps are found (`tool-items-schema/src/mappers/application.mapper.ts:45-56`;
 *   `utilities/src/dom/dom-change.service.ts:24-29,75-127,129-153`; focus lock:
 *   `utilities/src/dom/wcag/use-focus-trap.ts:12-35`).
 */
import { type CheckGroup, STEP_WAIT_TIME_FROM } from "@apty/agent-core";
import type { PageBuiltIns } from "../probes/page-built-ins.js";
import type { Finding } from "./check-group.js";
import { ignoreDomFindings5x } from "./ignore-dom.js";
import { isRec, jsonOf, type Rec } from "./pack-kit.js";
import type { ClientEvidence, RuleId } from "./types.js";

export interface ConfigHost {
  field: "contentURL" | "storageURL" | "aiBackendURL";
  origin: string;
}

const row = (
  ruleId: string,
  condition: string,
  group: CheckGroup,
  subject: string,
) => ({ ruleId: ruleId as RuleId, condition, group, subject });

const originOf = (url: string | undefined) => {
  if (!url) return undefined;
  try {
    return new URL(url).origin;
  } catch {
    return undefined;
  }
};

/** The hosts the Extension-mode player's background fetches from. */
export function configHostsOf(config: {
  contentURL?: string;
  storageURL?: string;
  aiBackendURL?: string;
}): ConfigHost[] {
  return (["contentURL", "storageURL", "aiBackendURL"] as const).flatMap(
    (field) => {
      const origin = originOf(config[field]);
      return origin ? [{ field, origin }] : [];
    },
  );
}

const insideAptyAi = (origin: string) => {
  const url = new URL(origin);
  return (
    url.protocol === "https:" &&
    (url.hostname === "apty.ai" || url.hostname.endsWith(".apty.ai"))
  );
};

/** The card names a host, never a URL: the host, and "over HTTP" when the scheme is not HTTPS. */
const named = (origin: string) => {
  const url = new URL(origin);
  return url.protocol === "https:" ? url.host : `${url.host} over HTTP`;
};

const USE: Record<ConfigHost["field"], string> = {
  contentURL:
    "every content file (app data, workflows, steps and the user's preferences)",
  storageURL:
    "saves of the user's preferences (completions and auto-trigger records)",
  aiBackendURL: "the widget's AI chat",
};

/** C-7: Extension mode only; the page's player config must have been read. */
export function extensionHostFindings(page: {
  mode?: "extension" | "injected";
  configHosts?: ConfigHost[];
  widgetPresent?: boolean;
  selfHosted?: boolean;
}): Finding[] {
  if (page.mode !== "extension" || !page.configHosts?.length) return [];
  const outside = page.configHosts.filter((h) => !insideAptyAi(h.origin));
  if (page.selfHosted && outside.length > 0) {
    const hosts = outside.map((h) => named(h.origin)).join(", ");
    return [
      {
        ...row("LD5-C-7", "C-7", "Load", "hosts"),
        label: `Self-hosted player: the Client build may reach its own hosts (${hosts})`,
        status: "pass",
        reason:
          "A self-hosted Client is built with the customer's content, storage and script hosts as its host permissions, not *.apty.ai. The Agent reads Apty's files from a self-hosted host only when the organization policy lists it in aptyContentOrigins.",
        evidence: outside.map(
          (h) => `player-config.json: ${h.field} ${named(h.origin)}`,
        ),
      },
    ];
  }
  if (outside.length === 0) {
    return [
      {
        ...row("LD5-C-7", "C-7", "Load", "hosts"),
        label:
          "The Client's content, storage and AI hosts are on *.apty.ai over HTTPS, which the extension may reach",
        status: "pass",
      },
    ];
  }
  return outside.map((host): Finding => {
    const base = {
      ...row("LD5-C-7", "C-7", "Load", host.field),
      evidence: [`player-config.json: ${host.field} ${named(host.origin)}`],
    };
    if (host.field === "contentURL" && page.widgetPresent === true) {
      return {
        ...base,
        label: `${named(host.origin)} is not on *.apty.ai, and the extension reaches it`,
        status: "pass",
        reason:
          "The widget is on the page, so the Client's background read app data from this host: the host answers the extension with CORS.",
      };
    }
    return {
      ...base,
      label: `The extension cannot reach ${named(host.origin)} without CORS`,
      status: "fail",
      reason: `The Apty Client may fetch only *.apty.ai over HTTPS. Its background uses ${named(host.origin)} (${host.field}) for ${USE[host.field]}, so those requests work only if the host answers them with CORS headers for the Client extension.`,
      fix: `Have ${new URL(host.origin).host} allow the Apty Client extension with CORS, or move ${host.field} to an apty.ai host over HTTPS, then reload.`,
    };
  });
}

/**
 * The page replaced browser built-ins the player calls (inferred from support
 * cases, not from the player's code): with Prototype.js 1.6's
 * `Function.prototype.bind`, which cannot construct classes, and with
 * SmartClient's `Set`, the 5.x widget never started. With the widget on the
 * page the player started anyway, so the row only informs.
 */
export function replacedBuiltInFindings(page: {
  builtIns?: PageBuiltIns;
  widgetPresent?: boolean;
}): Finding[] {
  const replaced = page.builtIns?.replaced ?? [];
  if (replaced.length === 0) return [];
  const library = page.builtIns?.prototypeJs
    ? ` (Prototype.js ${page.builtIns.prototypeJs})`
    : "";
  const names = replaced.slice(0, 6).join(", ");
  const base = {
    ...row("LD5-ENV-01", "ENV-01", "Load", "built-ins"),
    evidence: [`page: ${replaced.join(", ")}${library}`],
  };
  if (page.widgetPresent === true) {
    return [
      {
        ...base,
        label: `The page replaces ${names}${library}; the widget started anyway`,
        status: "info",
      },
    ];
  }
  return [
    {
      ...base,
      label: `The page replaces ${names}${library}`,
      status: "unknown",
      candidate: true,
      reason: `The page's own code replaces ${names}, which the player expects to be the browser's. On other pages that replaced Function.prototype.bind (Prototype.js 1.6) or Set (SmartClient) the 5.x widget never started, with no error in the console (seen in support cases, not read from the player's code).`,
      fix: "Compare with a page of the same application that does not load the library: if the widget shows there, send the page and library version to Apty engineering.",
    },
  ];
}

const USER_FILE_SUBJECTS = new Set(["user-file", "overwrite", "save"]);

/** C-6: the user-file rows say "?" for a self-hosted player, which never reads or writes that file. */
export function selfHostedHistory(rows: Finding[]): Finding[] {
  const reason =
    "This player is self-hosted: it keeps the user's preferences in this browser's storage, not in users/{id}.json, so the file says nothing about this user.";
  return [
    {
      ...row("UH5-C-6", "C-6", "User history", "self-hosted"),
      label:
        "Self-hosted player: the user's records stay in this browser; session tracking, analytics and the AI assistant are off",
      status: "info",
      reason:
        "Completions and auto-trigger records are kept per browser and profile, so another browser or a cleared profile starts again.",
    },
    ...rows.map((r): Finding => {
      if (!r.subject || !USER_FILE_SUBJECTS.has(r.subject)) return r;
      const { fix: _fix, evidence: _evidence, candidate: _c, ...rest } = r;
      return { ...rest, status: "unknown", reason };
    }),
  ];
}

const DEFAULT_DEBOUNCE_MS = 100;
const MAX_DEBOUNCE_MAXWAIT_MS = 5000;
/** Above this the step reacts noticeably late (`dom-config/limits.ts` DEBOUNCE_MAX_MS). */
const SLOW_DEBOUNCE_MS = 1500;
const STEP_TIMEOUT_BEFORE_F2_S = 5;

/** C-18: one row per DOM setting app-data.json sets away from the player's default. */
export function domConfigFindings(evidence: ClientEvidence): Finding[] {
  const app = jsonOf(evidence, "app-data.json");
  const config = isRec(app) && isRec(app.config) ? app.config : undefined;
  if (!config) return [];
  const dom: Rec = isRec(config.domConfig) ? config.domConfig : {};
  const workflow: Rec =
    isRec(config.widgetConfig) && isRec(config.widgetConfig.workflow)
      ? config.widgetConfig.workflow
      : {};
  const base = (subject: string) => ({
    ...row("ST5-C-18", "C-18", "Steps", subject),
    evidence: [`app-data.json: ${subject}`],
  });
  const out: Finding[] = [];
  // ADM5-03 owns the verdict when a condition matches <html> or <body>.
  const pageWide = ignoreDomFindings5x(evidence).some(
    (finding) => finding.status === "fail",
  );
  if (
    dom.ignoreDomChangeConditions !== null &&
    dom.ignoreDomChangeConditions !== undefined &&
    !pageWide
  ) {
    out.push({
      ...base("domConfig.ignoreDomChangeConditions"),
      label:
        "DOM changes inside the elements ignoreDomChangeConditions matches are not seen",
      status: "unknown",
      candidate: true,
      reason:
        "The player looks for a step's element again after each DOM change, but drops changes inside an element these conditions match or inside its children. A step whose element appears there is found only after another change, a scroll or a resize.",
      fix: "If the step's element is inside one of those elements, narrow the conditions in Admin, Application settings → Configuration → DOM analysis → Ignore DOM events; saving republishes app-data.json, then reload.",
    });
  }
  if (typeof dom.domDebounceTime === "number") {
    const wait = dom.domDebounceTime;
    const ceiling = Math.min(wait * 5, MAX_DEBOUNCE_MAXWAIT_MS);
    const slow = wait > SLOW_DEBOUNCE_MS;
    out.push({
      ...base("domConfig.domDebounceTime"),
      label: `After a DOM change the player waits ${wait} ms before looking again (default ${DEFAULT_DEBOUNCE_MS} ms)`,
      status: slow ? "unknown" : "info",
      ...(slow ? { candidate: true } : {}),
      reason: `The player reacts to the first change at once, then to the rest ${wait} ms after the page goes quiet, and at least every ${ceiling} ms while it keeps changing.${slow ? " A step or rule can react that late to its element." : ""}`,
    });
  }
  if (dom.enableShadowDOMSupport === true) {
    out.push({
      ...base("domConfig.enableShadowDOMSupport"),
      label: "Changes inside shadow DOM are watched too",
      status: "info",
    });
  }
  if (typeof dom.maxZIndex === "number") {
    out.push({
      ...base("domConfig.maxZIndex"),
      label: "maxZIndex is set, and the 5.x player does not read it",
      status: "info",
    });
  }
  if (workflow.enableFocusLock === true) {
    out.push({
      ...base("widgetConfig.workflow.enableFocusLock"),
      label:
        "Focus lock is on for every step: focus moves to the step's element and stays within it and the balloon",
      status: "info",
      // FlowsFocusTrap.tsx:13-22@3f3adba; AttachedStep.tsx:41-44@a2d73e67 adds the step's own focusLock.
      reason: `The user cannot Tab to the rest of the page while a step shows. Players from ${STEP_WAIT_TIME_FROM} also lock a step whose own focus lock is on.`,
    });
  }
  if (typeof workflow.workflowWaitTime === "number") {
    const seconds = workflow.workflowWaitTime;
    out.push({
      ...base("widgetConfig.workflow.workflowWaitTime"),
      label: `A step waits ${seconds} s for its element on players from ${STEP_WAIT_TIME_FROM}, ${STEP_TIMEOUT_BEFORE_F2_S} s on older ones`,
      status: "unknown",
      candidate: true,
      // flow-step.mapper.ts:47-50@a2d73e67 (AUDIT-CORRECTIONS F2), first released in 5.2.4.
      reason: `A step that is not optional waits workflowWaitTime × 1000 ms for its element from ${STEP_WAIT_TIME_FROM} and a fixed ${STEP_TIMEOUT_BEFORE_F2_S} s before; then it shows as broken. Which release this player is decides which wait applies.`,
    });
  }
  return out;
}
