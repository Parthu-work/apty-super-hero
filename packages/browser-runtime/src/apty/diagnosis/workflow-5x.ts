/**
 * The 5.x workflow rows WP8 part 1 left (SE flow WP8, finished by the
 * integrator): Load (LD5), Launch (LC5), Steps (ST5), Item info (LI5) and
 * User history (UH5), on the shared group shape (`check-group.ts`) so the
 * case run (WP10) reads them as it reads the 4.x groups. The rows the
 * content and widget checks already hold (WNV, CNV, SCH, AT5, ST5-01/02,
 * LC5-01) are not repeated. Paths are under apty-dap `packages/` at
 * `3f3adba` unless a row says `a2d73e67`.
 */

import {
  type AptyVersion,
  type Change5x,
  type CheckGroup,
  changedIn5x,
  groupsForVersion,
  mirrorFile,
  NEW_PANEL_FROM,
  type SymptomId,
  USER_FILE_RETRIED_FROM,
} from "@apty/agent-core";
import type { PageBuiltIns } from "../probes/page-built-ins.js";
import type { PageCsp } from "../probes/page-csp.js";
import type { PlayerOnPage } from "../probes/page-players.js";
import type { SalesforceFrame } from "../probes/salesforce-frame.js";
import type { ScriptLookups } from "../probes/script-lookups.js";
import type { WorldReads } from "../probes/world-reads.js";
import {
  type CheckGroupPack,
  collect,
  type FilesContext,
  type Finding,
  type GroupInputBase,
  type GroupOutput,
} from "./check-group.js";
import { clientBuildFinding5x } from "./client-build-5x.js";
import { csp5xFindings, type InjectedUrls5x } from "./csp-rows.js";
import {
  frameCoverageFinding,
  rejectedPatternFinding5x,
} from "./frame-coverage.js";
import { ignoreDomFindings5x } from "./ignore-dom.js";
import { permalinkIn } from "./launch-5x.js";
import {
  fileOf,
  isRec,
  jsonOf,
  type Rec,
  records,
  resolveItems,
  text,
} from "./pack-kit.js";
import {
  type ConfigHost,
  domConfigFindings,
  extensionHostFindings,
  replacedBuiltInFindings,
  selfHostedHistory,
} from "./platform-5x.js";
import type { RouteMoved } from "./route-change.js";
import { stepsFileName5x } from "./steps-5x.js";
import type { ClientEvidence, LoadedFile, RuleId } from "./types.js";

export interface PageFacts5x {
  url?: string;
  /** SPA5-01: the parts of the address that changed since the page loaded; absent when not read. */
  routeMoved?: RouteMoved;
  mode?: "extension" | "injected";
  /** The widget is hidden by display or restriction (the widget check's answer). */
  widgetHidden?: boolean | "unknown";
  /** When the page loaded (`performance.timeOrigin`, ms since the epoch): C-5. */
  loadedAt?: number;
  /** The external user ID `userIdentificationConfig` names, as the page holds it: C-2. */
  pageUser?: "found" | "absent";
  /** The page's `window.aptyAugmentation` top-level keys (SCR-10). */
  augmentation?:
    | { state: "absent" }
    | { state: "unreadable" }
    | { state: "keys"; keys: string[] };
  /** An `<apty-widget>` is on the page (the C-9 note). */
  widgetPresent?: boolean;
  /** SCR-08: each script element lookup, counted on the top frame. */
  lookups?: ScriptLookups;
  /** SCR-09: each window path and storage key's presence. */
  worldReads?: WorldReads;
  /** SCR-22/5x: the page's `iframe#aptyFrame` (Salesforce user session). */
  salesforceFrame?: SalesforceFrame;
  /** C-6: the player's config says it is self-hosted. */
  selfHosted?: boolean;
  /** C-7: the Extension-mode player's content, storage and AI hosts. */
  configHosts?: ConfigHost[];
  /** The browser built-ins the page replaced with its own code. */
  builtIns?: PageBuiltIns;
  /** The page's CSP policies (LD5-CSP-*); absent when none was read. */
  csp?: PageCsp;
  /** Injected mode: the URLs the player loads from the page itself. */
  injectedUrls?: InjectedUrls5x;
  /** ADM5-01: the page's cross-origin frames, origin and path; absent when not read. */
  frameUrls?: string[];
  /** COEX5-01, FRM5-01: the players on the page. */
  players?: readonly PlayerOnPage[];
}

export interface Workflow5xInput extends GroupInputBase {
  page: PageFacts5x;
}

const V: AptyVersion = "5.x";

const row = (
  ruleId: string,
  condition: string,
  group: CheckGroup,
  subject: string,
) => ({
  ruleId: ruleId as RuleId,
  condition,
  group,
  subject,
});

/**
 * W5-06 / C-10: a failed start is logged with `logger.debug`
 * (`define-widget-content-script.tsx:74-84`), so the console shows nothing:
 * the browser hides debug by default, and from 5.2.5 the player prints only
 * warnings and errors until its log level is set in the page's own storage
 * (rc-5.2.5 `dev-mode/dev-mode.ts:4,46-50`; no default level before it).
 */
export const startUpLoggedAtDebug5x = (label: string): Finding => ({
  ...row("LD5-W5-06", "W5-06", "Load", "init"),
  label,
  status: "unknown",
  reason:
    "Any service that fails to start (rules, themes, segments, restriction, locale, permalink) stops the widget with no visible error: it is logged at debug level, which the Console hides by default and the player itself leaves out from 5.2.5, so a clean console proves nothing. To turn on the player's logs, set localStorage apty_player_log_level = DEBUG in the page's Console, then reload with the Console's Verbose level on and look for the service that failed.",
});

/**
 * The player shows the AI chat unless app-data.json's
 * `widgetConfig.features.aiAssistant` is false (`widget/home/HomePage.tsx:31`).
 */
function aiAssistantOf(input: Workflow5xInput): { aiAssistant?: boolean } {
  const appData = jsonOf(input.evidence, "app-data.json");
  if (!isRec(appData)) return {};
  const features = (
    (appData.config as Rec | undefined)?.widgetConfig as Rec | undefined
  )?.features as Rec | undefined;
  return { aiAssistant: features?.aiAssistant !== false };
}

/** The page's security policy against what the Injected player loads from the page. */
export const pageCspFindings5x = (input: Workflow5xInput): Finding[] =>
  csp5xFindings({ ...input.page, ...aiAssistantOf(input) });

/** Load rows A's `load-5x.ts` does not hold (W5-01, W5-02, W5-06, W5-77); app-data, languages and theme are LD5-01…03 there. */
function loadFindings(input: Workflow5xInput): Finding[] {
  const out: Finding[] = [];
  if (input.page.mode === "injected") {
    out.push({
      ...row("LD5-W5-02", "W5-02", "Load", "storage-iframe"),
      label: "Injected mode: the storage frame must load within 15 s",
      status: "unknown",
      reason:
        "In injected mode the widget starts only after the storage frame loads; a frame that does not load is never reported. The frame is third-party on this site, so the browser may keep its storage per site (browser behaviour, not verified).",
    });
  }
  out.push(
    {
      ...row("LD5-W5-01", "W5-01", "Load", "top-frame"),
      label: "The widget runs only in the top frame (extension mode)",
      status: "info",
    },
    startUpLoggedAtDebug5x("Start-up errors are logged only at debug level"),
  );
  out.push(...extensionHostFindings(input.page));
  const frames = frameCoverageFinding({
    version: "5.x",
    evidence: input.evidence,
    mode: input.page.mode,
    frameUrls: input.page.frameUrls,
    symptoms: input.symptoms,
  });
  if (frames) out.push(frames);
  if (input.page.mode !== "injected") {
    const rejected = rejectedPatternFinding5x(input.evidence, input.symptoms);
    if (rejected) out.push(rejected);
    const build = clientBuildFinding5x(input.evidence, input.symptoms);
    if (build) out.push(build);
  }
  out.push(...replacedBuiltInFindings(input.page));
  out.push(...pageCspFindings5x(input));
  // WP15: with all three IDs given, the page's address is not matched.
  if (!input.evidence.idsGiven) {
    out.push({
      ...row("LD5-W5-77", "W5-77", "Load", "regex"),
      label: "Environment URLs are never matched as regular expressions in 5.x",
      status: "info",
    });
  }
  return out;
}

const stepsOf = (
  input: Workflow5xInput,
  workflow: Rec,
): LoadedFile | undefined => {
  const name = stepsFileName5x(workflow);
  return name ? fileOf(input.evidence, name) : undefined;
};

/**
 * Launch rows A's `launch-5x.ts` does not hold (W5-34, W5-75); the link,
 * the launchers, the shared gate and the start step are LC5-01…04 there.
 */
function launchFindings(input: Workflow5xInput): Finding[] {
  const out: Finding[] = [
    {
      ...row("LC5-W5-34", "W5-34", "Launch", "widget-click"),
      label: "A widget click is not re-checked and replaces a running workflow",
      status: "info",
    },
  ];
  const link = input.page.url ? permalinkIn(input.page.url) : undefined;
  if (link?.type === "WF" && link.sourceId) {
    out.push({
      ...row("LC5-W5-75", "W5-75", "Launch", "permalink-init"),
      label: "A link launches before the player has finished starting",
      status: "unknown",
      candidate: true,
      source: "page",
      reason:
        "The link is acted on during the player's start-up, before its messaging is ready, so the first step may end in an error (read from code, not confirmed).",
    });
  }
  return out;
}

/**
 * Steps rows A's `step-play-5x.ts` does not hold (W5-48, W5-53, W5-54,
 * W5-56, W5-63, W5-64, W5-73, W5-76); the order gap, timing, advance,
 * frames, split and its targets, and the element's screen token are
 * ST5-01, ST5-03…10 there.
 */
function stepFindings(input: Workflow5xInput, workflow: Rec): Finding[] {
  const file = stepsOf(input, workflow);
  if (!file || file.status !== "ok" || file.wholeFileRejected) return [];
  const steps = records(file.json);
  const out: Finding[] = [];
  const wid = text(workflow.sourceId) ?? text(workflow.id) ?? "";
  for (const step of steps) {
    if (step.stepType !== "ATTACHED") continue;
    const sid = text(step.id) ?? String(step.order);
    const label = `Step ${String(step.order)}`;
    const element = isRec(step.element) ? step.element : {};
    if (Array.isArray(element.iframesPath) && element.iframesPath.length > 0) {
      out.push({
        ...row("ST5-W5-76", "W5-76", "Steps", sid),
        label: `${label}: a broken step in a frame may not recover by itself`,
        status: "unknown",
        candidate: true,
        reason:
          "The broken-step card is set in the main window and recovery looks for the element in the main document only (read from code, not confirmed).",
      });
    }
    // W5-48: present is enough to activate; the balloon needs visibility.
    if (step.showWhenOutsideViewPort !== true) {
      out.push({
        ...row("ST5-W5-48", "W5-48", "Steps", sid),
        label: `${label}: the balloon shows only while its element is visible`,
        status: "info",
      });
    }
  }
  if (workflow.enableAutoPilot) {
    out.push({
      ...row("ST5-W5-63", "W5-63", "Steps", wid),
      label: "Autopilot cannot click Next, type or pick values",
      status: "info",
    });
  }
  out.push(
    {
      ...row("ST5-W5-53", "W5-53", "Steps", wid),
      label:
        "A run resumes after navigation only on the same application and environment, if still published",
      status: "info",
    },
    {
      ...row("ST5-W5-73", "W5-73", "Steps", wid),
      label: "Moving to another environment's page hides the run",
      status: "info",
    },
    {
      ...row("ST5-W5-54", "W5-54", "Steps", wid),
      label: `A run is abandoned after ${Number(workflow.contentRunExpiryTime) > 0 ? Number(workflow.contentRunExpiryTime) : 30} min without a step`,
      status: "info",
    },
    {
      ...row("ST5-W5-64", "W5-64", "Steps", wid),
      label: "Steps wait while the tab is hidden or not focused",
      status: "info",
    },
  );
  const hidden = input.page.widgetHidden;
  if (hidden === true || hidden === "unknown") {
    out.push({
      ...row("ST5-W5-56", "W5-56", "Steps", wid),
      label:
        "With the widget hidden, a linked or auto-started run is invisible",
      status: hidden === true ? "fail" : "unknown",
      candidate: hidden !== true,
      reason:
        "Step balloons render only while the widget's display is on and the page is not restricted; an auto-started or linked run then plays with nothing on screen.",
      fix: "Show the widget for this environment and audience, publish and reload.",
    });
  }
  return out;
}

/** User history rows (G5-22, W5-59, W5-60, W5-62, W5-68). */
function historyFindings(
  input: Workflow5xInput,
  workflow: Rec | undefined,
): Finding[] {
  const out: Finding[] = [];
  const user = Object.values(input.evidence.files).find((f) =>
    /^users\/[^/]+\.json$/.test(f.name),
  );
  const empty =
    user?.status === "ok" &&
    isRec(user.json) &&
    Object.keys(user.json).length === 0;
  if (user && empty) {
    out.push({
      ...row("UH5-G5-22", "G5-22", "User history", "user-file"),
      label:
        "The user has no preferences file yet: no completions or auto-trigger records",
      status: "info",
    });
  } else if (user) {
    // user-preference.service.ts:62-75: parsed whole, empty on any failure.
    const mirrored =
      user.status === "ok"
        ? mirrorFile("5.x", user.name, user.json)?.wholeFileRejected
        : undefined;
    const rejected =
      Boolean(user.wholeFileRejected ?? mirrored) ||
      (user.status !== "ok" && user.status !== "http_error");
    out.push({
      ...row("UH5-G5-22", "G5-22", "User history", "user-file"),
      label: rejected
        ? "The user's file is unreadable to the player"
        : "The user's file is read",
      status: rejected
        ? "fail"
        : user.status === "http_error"
          ? "info"
          : "pass",
      ...(rejected
        ? {
            reason:
              "The player reads the user's file whole; one field it rejects (or a failed read) gives empty preferences, so completions and auto-trigger records are forgotten.",
            fix: "Ask Apty support to repair the user's preference file.",
            evidence: mirrored
              ? [`users/{userId}.json: ${mirrored.field} ${mirrored.reason}`]
              : [],
          }
        : {}),
    });
  }
  out.push(...userFileFindings(input, workflow, user));
  out.push(
    {
      ...row("UH5-W5-60", "W5-60", "User history", "repeat"),
      label:
        "Only auto-trigger records and rules on workflow progress stop a workflow being offered again",
      status: "info",
    },
    {
      ...row("UH5-W5-59", "W5-59", "User history", "feedback"),
      label: "Feedback is recorded on submit only",
      status: "info",
    },
  );
  if (workflow?.enableSuccess && workflow.enableFeedback) {
    out.push({
      ...row("UH5-W5-62", "W5-62", "User history", text(workflow.id) ?? ""),
      label:
        "Success plus feedback: with feedback already given, the run is never marked complete",
      status: "info",
    });
  }
  return input.page.selfHosted ? selfHostedHistory(out) : out;
}

/** Why a failed save of the user's file shows nowhere (C-3). */
export const silentSave5x = (release: string | undefined): string =>
  changedIn5x(release, USER_FILE_RETRIED_FROM) === "after"
    ? "the player tries the save three times and then reports nothing"
    : "the player's save never reports an error";

/**
 * C-2, for every symptom the user's record decides: an external user ID that
 * is missing or not a string falls back to the Apty ID, kept per application
 * and environment, while the user file is per application
 * (`user-tracking.service.ts:46-76,153-172@3f3adba`;
 * `storage/local-storage.service.ts:125-128`).
 */
export function userIdentityFinding(input: {
  evidence: ClientEvidence;
  page: { pageUser?: "found" | "absent" };
}): Finding | undefined {
  const config = (jsonOf(input.evidence, "app-data.json") as Rec | undefined)
    ?.config as Rec | undefined;
  const ident = isRec(config?.userIdentificationConfig)
    ? config.userIdentificationConfig
    : undefined;
  if (ident && text(ident.type) && text(ident.value)) {
    if (input.page.pageUser === "absent") {
      return {
        ...row("UH5-C-2", "C-2", "User history", "user-id"),
        label:
          "The user's ID is not on the page: the player uses its own Apty ID",
        status: "fail",
        reason: `app-data.json names the user's ID in ${text(ident.type)} "${text(ident.value)}", which this page does not hold (or not as text), so the player falls back to its own Apty ID, kept per application and environment. Progress, favourites and auto-trigger records saved under the real ID are not seen here.`,
        // C-16: dev mode shows the ID the player uses (DevModeSection.tsx:136-145@3f3adba).
        fix: "Make the page set the user's ID where app-data.json names it before Apty starts, or change userIdentificationConfig in Admin. To see the ID the player uses instead, set localStorage apty_player_dev_mode to 'true', reload and open the widget's Settings.",
        evidence: [
          `app-data.json: userIdentificationConfig ${text(ident.type)}`,
        ],
      };
    }
  } else if (config) {
    return {
      ...row("UH5-C-2", "C-2", "User history", "user-id"),
      label:
        "Users are known by the player's own Apty ID, kept per application and environment",
      status: "info",
    };
  }
  return undefined;
}

/**
 * The user file's own risks (WP17), apty-dap @3f3adba:
 * - C-2: `userIdentityFinding`;
 * - C-4: a read that fails (schema or network) gives empty preferences, and
 *   the next save writes them over the stored file
 *   (`cdn-reader-api.ts:86-98`; `user-preference.service.ts:40-54`). From
 *   USER_FILE_RETRIED_FROM only a file that fails the schema does so;
 * - C-3: a save that fails is silent, since `post` never throws
 *   (`axios-client.ts:143-157`; `user-preference.service.ts:13-19`): only a
 *   candidate when the file holds no record of this workflow.
 */
export function userFileFindings(
  input: Workflow5xInput,
  workflow: Rec | undefined,
  user: LoadedFile | undefined,
): Finding[] {
  const identity = userIdentityFinding(input);
  const out: Finding[] = identity ? [identity] : [];
  const unreadable =
    user !== undefined &&
    (user.status !== "ok" && user.status !== "http_error"
      ? true
      : user.status === "ok" &&
        Boolean(
          user.wholeFileRejected ??
            mirrorFile("5.x", user.name, user.json)?.wholeFileRejected,
        ));
  const fetchChange = changedIn5x(
    input.evidence.playerRelease,
    USER_FILE_RETRIED_FROM,
  );
  if (user?.status === "failed" && fetchChange !== "before") {
    out.push({
      ...row("UH5-C-4", "C-4", "User history", "overwrite"),
      label: "What the user completes now is saved",
      status: fetchChange === "after" ? "fail" : "unknown",
      ...(fetchChange === "after" ? {} : { candidate: true }),
      reason: `${fetchChange === "after" ? "The" : `From ${USER_FILE_RETRIED_FROM} the`} player tries the user's file three times, then uses the last copy this browser kept. With no such copy it works from empty preferences and saves nothing until the file can be read.${fetchChange === "after" ? "" : " An older player works from empty preferences and saves them over the stored file."}`,
      fix: "Make the user's file reachable from this page (network, proxy or CDN rule), then reload before the user runs anything else.",
    });
  } else if (unreadable) {
    out.push({
      ...row("UH5-C-4", "C-4", "User history", "overwrite"),
      label: "The next save overwrites the user's progress",
      status: "fail",
      reason:
        "The player could not read the user's file, so it works from empty preferences; the next completion, favourite or auto-trigger saves those empty preferences over the stored file.",
      fix: "Ask Apty support to repair the user's file before the user runs anything else.",
    });
  }
  const sourceId = text(workflow?.sourceId);
  if (user?.status === "ok" && !unreadable && sourceId && isRec(user.json)) {
    const progress = user.json.toolsCompletionProgress;
    const seen = JSON.stringify(progress ?? {}).includes(sourceId);
    if (!seen) {
      out.push({
        ...row("UH5-C-3", "C-3", "User history", "save"),
        label: "No record of this workflow in the user's file",
        status: "unknown",
        candidate: true,
        reason: `If the user already completed it or it already started by itself, the save failed silently: ${silentSave5x(input.evidence.playerRelease)}.`,
        fix: "Ask the user to complete it once more and check the file again; if the record is still missing, send the support bundle.",
      });
    }
  }
  return out;
}

/** Item info rows (W5-24); names and labels are A's LI5-01, LI5-02 (`list-5x.ts`). */
function itemFindings(): Finding[] {
  const out: Finding[] = [
    {
      ...row("LI5-W5-24", "W5-24", "Item", "completed"),
      label: "Completed workflows stay listed",
      status: "info",
    },
  ];
  return out;
}

/**
 * G5-11: which pages the widget has. Before NEW_PANEL_FROM: help library
 * and settings always, Ask Dapty and reminders by feature
 * (`widget/WidgetTabBar.tsx:30-71` in rc-5.2.4).
 */
function widgetTabs(
  features: Rec | undefined,
  change: Change5x,
): Pick<Finding, "label" | "reason"> {
  const aiOff = features?.aiAssistant === false;
  const hidden = [
    ...(aiOff ? ["Ask Dapty"] : []),
    ...(features?.reminders === false ? ["reminders"] : []),
  ].join(", ");
  const newPanel = aiOff
    ? "Widget pages: Resources (the help library) and Checklists; Ask Dapty is off"
    : "Widget pages: Ask Dapty and Checklists";
  const noResources =
    "With the AI assistant on, the help library is on the Ask Dapty page, so a missing Resources tab is expected. It is a page of its own only with the AI assistant off.";
  if (change === "after") {
    return { label: newPanel, ...(aiOff ? {} : { reason: noResources }) };
  }
  return {
    label: hidden
      ? `Widget tabs hidden: ${hidden}`
      : "Widget tabs: shown (a self-hosted player turns Ask Dapty off)",
    ...(change === "unknown"
      ? {
          reason: `The player version was not read. From ${NEW_PANEL_FROM} there is no reminders tab, and the Checklists tab always shows. ${noResources}`,
        }
      : {}),
  };
}

/** What the files cannot decide for these symptoms, named so the SE knows it was considered (W5-10, W5-21, G5-10, G5-11, P5-01, W5-33, W5-57, W5-65, W5-68…W5-72). */
function contextFindings(
  input: Workflow5xInput,
  workflow: Rec | undefined,
): Finding[] {
  const has = (s: SymptomId) => input.symptoms.includes(s);
  const out: Finding[] = [];
  if (has("S-LIST")) {
    const appData = jsonOf(input.evidence, "app-data.json");
    const features = isRec(appData)
      ? (((appData.config as Rec | undefined)?.widgetConfig as Rec | undefined)
          ?.features as Rec | undefined)
      : undefined;
    out.push(
      {
        ...row("WNV-W5-10", "W5-10", "Widget", "rules-pending"),
        label: "While rule results are still loading, the widget stays hidden",
        status: "unknown",
        reason:
          "The display is recomputed only once rule results arrive; a rule that never finishes leaves the widget hidden.",
      },
      {
        ...row("LI5-W5-21", "W5-21", "Audience", "results-pending"),
        label:
          "Items with segments or a visibility rule are hidden if results are not ready within about 1.5 s",
        status: "unknown",
      },
      {
        ...row("LI5-G5-10", "G5-10", "Widget", "unused-fields"),
        label:
          "Environment enableWidget, its visibility rule, enabledForOtherUser and enableForInjectedWidget are not read by the 5.x player",
        status: "info",
      },
      {
        ...row("LI5-G5-11", "G5-11", "Widget", "tabs"),
        ...widgetTabs(
          features,
          changedIn5x(input.evidence.playerRelease, NEW_PANEL_FROM),
        ),
        status: "info",
      },
      {
        ...row("LI5-P5-01", "P5-01", "Item", "popup"),
        label:
          "A popup layout falls back from the user's language to English, then to none",
        status: "info",
      },
      {
        ...row("LC5-W5-72", "W5-72", "Launch", "checklist"),
        label:
          "A checklist item lists only visible, translated workflows and opens them without re-checking",
        status: "info",
      },
    );
  }
  if (has("S-AUTO")) {
    out.push(
      {
        ...row("AT5-W5-33", "W5-33", "Auto-trigger", "record"),
        label:
          "The trigger is recorded when the workflow starts, not when it completes",
        status: "info",
      },
      {
        ...row("AT5-W5-69", "W5-69", "Auto-trigger", "queue"),
        label:
          "A rule rise while another workflow runs is used up; triggers queue one at a time",
        status: "unknown",
        candidate: true,
        reason:
          "If another workflow was running when the rule became true, the rise is spent and an every-time trigger needs the rule to fall and rise again.",
      },
      {
        ...row("AT5-W5-70", "W5-70", "Auto-trigger", "record-on-error"),
        label: "The trigger is recorded even when its first step broke",
        status: "unknown",
        candidate: true,
        reason:
          "A once-only trigger is used up even if the run broke at once (read from code, not confirmed).",
      },
      {
        ...row("AT5-W5-71", "W5-71", "Auto-trigger", "after-delay"),
        label:
          "After the delay only open dialogs and frequency are checked again",
        status: "info",
      },
      {
        ...row("AT5-W5-65", "W5-65", "Auto-trigger", "stored-error"),
        label:
          "A run that ended in an error stays stored and blocks every auto-trigger",
        status: "unknown",
        candidate: true,
        reason:
          "A step activation error leaves the run stored with no expiry; it retries on every reload and counts as an open dialog. Clearing the site's storage ends it.",
      },
    );
  }
  if (has("S-LAUNCH") || has("S-STEP")) {
    out.push(
      {
        ...row(
          "ST5-W5-57",
          "W5-57",
          "Steps",
          workflow ? (text(workflow.sourceId) ?? "") : "end",
        ),
        label:
          "The run ends with no next step, at a split's end or on hand-off; completion waits for the success and feedback dialogs",
        status: "info",
      },
      {
        ...row("UH5-W5-68", "W5-68", "Steps", "hand-off"),
        label:
          "A split hand-off marks this workflow complete and skips its success and feedback",
        status: "info",
      },
    );
  }
  return out;
}

/** @internal */
export function runWorkflow5x(input: Workflow5xInput): GroupOutput {
  const wanted = new Set(groupsForVersion(input.symptoms, V));
  const items = records(jsonOf(input.evidence, "workflow.json"));
  const matches = input.query ? resolveItems(items, input.query) : [];
  const workflow = matches.length === 1 ? matches[0] : undefined;
  const launching = input.symptoms.includes("S-LAUNCH");
  const stepping = input.symptoms.includes("S-STEP");
  const all: Finding[] = [
    ...loadFindings(input),
    ...(input.symptoms.includes("S-LIST") ? itemFindings() : []),
    ...(launching ? launchFindings(input) : []),
    ...(workflow && (launching || stepping)
      ? stepFindings(input, workflow)
      : []),
    ...(input.symptoms.includes("S-AUTO")
      ? historyFindings(input, workflow)
      : []),
    ...contextFindings(input, workflow),
    ...domConfigFindings(input.evidence),
    ...ignoreDomFindings5x(input.evidence),
  ];
  return collect(
    V,
    all.filter((f) => wanted.has(f.group) || f.group === "Element"),
  );
}

export const workflow5x: CheckGroupPack<Workflow5xInput> = {
  id: "workflow-5x",
  version: V,
  groups: ["Load", "Item", "Launch", "Steps", "Element", "User history"],
  files: (version: AptyVersion, symptom: SymptomId, context?: FilesContext) => {
    if (version !== "5.x") return [];
    const base = ["app-data.json", "workflow.json"];
    const steps = context?.itemId ? [`workflow-${context.itemId}.json`] : [];
    switch (symptom) {
      case "S-LIST":
      case "S-AUTO":
        // The user's file is read by `case-run/user-file.ts` with the intake's user ID.
        return base;
      case "S-LAUNCH":
      case "S-STEP":
        return [...base, ...steps];
      case "S-ADMIN":
      case "S-PAGE":
        // ADM5-01: the Client is built from every application's URLs.
        return ["app-data.json", "app-urls.json"];
      default:
        return [];
    }
  },
  run: runWorkflow5x,
};
