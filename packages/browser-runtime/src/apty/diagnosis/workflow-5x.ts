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
  type CheckGroup,
  groupsForVersion,
  mirrorFile,
  type SymptomId,
} from "@apty/agent-core";
import {
  type CheckGroupPack,
  collect,
  type FilesContext,
  type Finding,
  type GroupInputBase,
  type GroupOutput,
} from "./check-group.js";
import {
  fileOf,
  isRec,
  jsonOf,
  type Rec,
  records,
  resolveItems,
  text,
} from "./pack-kit.js";
import { orderGap, stepsFileName5x } from "./steps-5x.js";
import type { LoadedFile, RuleId } from "./types.js";

export interface PageFacts5x {
  url?: string;
  mode?: "extension" | "injected";
  /** The widget is hidden by display or restriction (the widget check's answer). */
  widgetHidden?: boolean | "unknown";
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

/** Load rows (W5-01, W5-02, W5-05, W5-06, W5-07, G5-06, W5-77). */
function loadFindings(input: Workflow5xInput): Finding[] {
  const out: Finding[] = [];
  const appData = fileOf(input.evidence, "app-data.json");
  // cdn.service.ts:181-185: no app-data.json means "No application found".
  if (appData.status !== "ok") {
    const missing =
      appData.status === "http_error" || appData.status === "empty";
    out.push({
      ...row("LD5-W5-05", "W5-05", "Load", "app-data.json"),
      label: missing ? "app-data.json is missing" : "app-data.json: not read",
      status: missing ? "fail" : "unknown",
      ...(missing
        ? {
            reason:
              'app-data.json could not be loaded, so the 5.x player stops with "No application found" and nothing shows.',
            fix: "In Admin, publish the application again, then reload.",
            evidence: [
              `app-data.json: ${appData.status}${appData.httpStatus ? ` (HTTP ${appData.httpStatus})` : ""}`,
            ],
          }
        : { reason: `app-data.json was not read (${appData.status}).` }),
    });
  }
  // cdn.service.ts:208-226, locale.service.ts:30-54: no enabled locale throws.
  const locales = fileOf(input.evidence, "application-locales.json");
  if (locales.status === "ok" || locales.status === "empty") {
    const enabled = records(locales.json).filter((l) => l.enabled !== false);
    out.push(
      enabled.length === 0
        ? {
            ...row("LD5-W5-07", "W5-07", "Load", "locales"),
            label: "No enabled language",
            status: "fail",
            reason:
              "application-locales.json lists no enabled language, so the 5.x player's language set-up throws and the player does not start.",
            fix: "In Admin, enable at least one language for the application and publish.",
            evidence: [
              `application-locales.json: ${records(locales.json).length} row(s), none enabled`,
            ],
          }
        : {
            ...row("LD5-W5-07", "W5-07", "Load", "locales"),
            label: `${enabled.length} enabled language(s)`,
            status: "pass",
          },
    );
  }
  // theme.mapper.ts:27-31: defaultThemeId must be a known theme.
  const defaultThemeId = isRec(appData.json)
    ? text(appData.json.defaultThemeId)
    : undefined;
  const themes = fileOf(input.evidence, "theme.json");
  if (defaultThemeId && (themes.status === "ok" || themes.status === "empty")) {
    const found = records(themes.json).some(
      (t) => text(t.id) === defaultThemeId,
    );
    out.push({
      ...row("LD5-G5-06", "G5-06", "Load", "theme"),
      label: found
        ? "Default theme is published"
        : "Default theme not in theme.json",
      status: found ? "pass" : "unknown",
      ...(found
        ? {}
        : {
            candidate: true,
            reason: `app-data.json's default theme ${defaultThemeId} is not in theme.json; unless it is one of the player's built-in themes, the player stops with "No Default Theme available".`,
            fix: "In Admin, pick a published theme as the application's default and publish.",
          }),
    });
  }
  if (input.page.mode === "injected") {
    out.push({
      ...row("LD5-W5-02", "W5-02", "Load", "storage-iframe"),
      label: "Injected mode: the storage frame must load within 15 s",
      status: "unknown",
      reason:
        "In injected mode the widget starts only after the storage frame loads; a frame that does not load is never reported.",
    });
  }
  out.push(
    {
      ...row("LD5-W5-01", "W5-01", "Load", "top-frame"),
      label: "The widget runs only in the top frame (extension mode)",
      status: "info",
    },
    {
      ...row("LD5-W5-06", "W5-06", "Load", "init"),
      label: "Start-up errors are logged only at debug level",
      status: "unknown",
      reason:
        "Any service that fails to start (rules, themes, segments, restriction, locale, permalink) stops the widget with no visible error.",
    },
    {
      ...row("LD5-W5-77", "W5-77", "Load", "regex"),
      label: "Environment URLs are never matched as regular expressions in 5.x",
      status: "info",
    },
  );
  return out;
}

type Permalink5x =
  | { invalid: string }
  | { workflow: string; step?: string; autopilot: boolean };

/**
 * `permalink.service.ts:36-126`: the first `aptyref` key (any case), also
 * inside a nested query; `WF:<sourceId>[:<stepId>]` exactly, else
 * "Unknown permalink type" (W5-74); autopilot needs `autopilot=true`.
 */
export function permalink5x(url: string | undefined): Permalink5x | undefined {
  if (!url) return undefined;
  let search: string;
  try {
    search = new URL(url).search.slice(1);
  } catch {
    return undefined;
  }
  const seen = new Set<string>();
  const find = (query: string): string | undefined => {
    for (const [key, value] of new URLSearchParams(query)) {
      if (key.toLowerCase() === "aptyref") return value;
      const at = value.indexOf("?");
      if (at !== -1 && !seen.has(value.slice(at + 1))) {
        seen.add(value.slice(at + 1));
        const nested = find(value.slice(at + 1));
        if (nested) return nested;
      }
    }
    return undefined;
  };
  const ref = find(search);
  if (!ref) return undefined;
  const parts = ref.split(":");
  if (parts[0] !== "WF" || parts.length < 2 || parts.length > 3) {
    return parts[0] === "KC" || parts[0] === "AN"
      ? undefined
      : { invalid: ref };
  }
  const autopilot =
    new URLSearchParams(url.split("?")[1] ?? "").get("autopilot") === "true";
  return {
    workflow: parts[1] ?? "",
    ...(parts[2] ? { step: parts[2] } : {}),
    autopilot,
  };
}

const stepsOf = (
  input: Workflow5xInput,
  workflow: Rec,
): LoadedFile | undefined => {
  const name = stepsFileName5x(workflow);
  return name ? fileOf(input.evidence, name) : undefined;
};

/** Launch rows (W5-34…W5-38, W5-40 decided on the page, W5-74, W5-75). */
function launchFindings(
  input: Workflow5xInput,
  workflow: Rec | undefined,
  name: string,
): Finding[] {
  const out: Finding[] = [];
  const link = permalink5x(input.page.url);
  if (link) {
    const base = row("LC5-W5-38", "W5-38", "Launch", "permalink");
    if ("invalid" in link) {
      out.push({
        ...base,
        ruleId: "LC5-W5-74",
        condition: "W5-74",
        label: "The page's Apty link is not a workflow link",
        status: "fail",
        source: "page",
        reason: `The page's aptyref "${link.invalid}" is not WF:<id>[:<step>], so the player logs "Unknown permalink type" and opens nothing.`,
        fix: "Copy the workflow's link again from Studio.",
      });
    } else {
      const all = records(jsonOf(input.evidence, "workflow.json"));
      const target = all.find((w) => text(w.sourceId) === link.workflow);
      out.push(
        target
          ? {
              ...base,
              label: `The link opens "${text((records(target.locales)[0] ?? {}).name) ?? link.workflow}" (not gated)`,
              status: "pass",
              source: "page",
              ...(link.autopilot && !target.enableAutoPilot
                ? {
                    reason:
                      "The link asks for autopilot, but the workflow's autopilot is off, so it plays normally.",
                  }
                : {}),
            }
          : {
              ...base,
              label: `The link names workflow ${link.workflow}, which is not published here`,
              status: "fail",
              source: "page",
              reason: `No workflow in workflow.json has the source ID ${link.workflow}, so the link opens nothing.`,
              fix: "Publish the workflow to this environment, or copy its link again from Studio.",
            },
        {
          ...row("LC5-W5-75", "W5-75", "Launch", "permalink-init"),
          label: "A link launches before the player has finished starting",
          status: "unknown",
          candidate: true,
          source: "page",
          reason:
            "The link is acted on during the player's start-up, before its messaging is ready, so the first step may end in an error (read from code, not confirmed).",
        },
      );
    }
  }
  out.push(
    {
      ...row("LC5-W5-34", "W5-34", "Launch", "widget-click"),
      label: "A widget click is not re-checked and replaces a running workflow",
      status: "info",
    },
    {
      ...row("LC5-W5-36", "W5-36", "Launch", "gate"),
      label:
        "Launchers, Ask Dapty, announcements, auto-trigger and step buttons need the segment and visibility rows above to pass",
      status: "info",
    },
    {
      ...row("LC5-W5-35", "W5-35", "Launch", "launcher"),
      label: "Launchers: not checked (launcher files come in a later phase)",
      status: "unknown",
    },
  );
  // W5-40 (workflow-step.service.ts:129-143): the last visible entry point, by its rule.
  if (workflow) {
    const file = stepsOf(input, workflow);
    const steps = file?.status === "ok" ? records(file.json) : [];
    const entries = steps.filter(
      (s) => s.stepType === "ATTACHED" && s.enableEntryPoint === true,
    );
    const results = input.evidence.ruleEval?.results ?? {};
    const decided = entries.map((s) => {
      const rule = text(s.entryPointRuleId);
      return { s, rule, result: rule ? (results[rule] ?? "unknown") : true };
    });
    const start = [...decided].reverse().find((d) => d.result === true);
    if (entries.length > 0) {
      const open = decided.some((d) => d.result === "unknown");
      out.push({
        ...row(
          "LC5-W5-40",
          "W5-40",
          "Launch",
          `${text(workflow.id) ?? ""}:entry`,
        ),
        label: start
          ? `"${name}" starts at the entry point at order ${String(start.s.order)}`
          : open
            ? `"${name}"'s entry points: decided on the page`
            : `No entry point of "${name}" passes its rule here`,
        status: start
          ? "pass"
          : open
            ? "unknown"
            : steps.some((s) => s.order === 1)
              ? "info"
              : "fail",
        source: "page",
        ...(!start && !open
          ? steps.some((s) => s.order === 1)
            ? {
                reason:
                  "Every entry point's rule is false on this page, so the run starts at step 1.",
              }
            : {
                reason: `Every entry point's rule is false on this page and "${name}" has no step 1, so the launch fails silently.`,
                fix: "In Studio, fix the entry point's rule or add a first step, and publish.",
              }
          : {}),
      });
    }
  }
  return out;
}

const ADVANCE = new Set([
  "CLICK_NEXT",
  "CLICK_ELEMENT",
  "MOUSEOVER_ELEMENT",
  "CHANGE_ELEMENT",
  "INPUT_ELEMENT",
  "MOUSEDOWN_ELEMENT",
]);

/** Steps rows (W5-43…W5-56, W5-63, W5-64, W5-66, W5-67, W5-73, W5-76). */
function stepFindings(
  input: Workflow5xInput,
  workflow: Rec,
  name: string,
): Finding[] {
  const file = stepsOf(input, workflow);
  if (!file || file.status !== "ok" || file.wholeFileRejected) return [];
  const steps = records(file.json);
  const out: Finding[] = [];
  const wid = text(workflow.sourceId) ?? text(workflow.id) ?? "";
  const gap = orderGap(steps);
  if (gap && input.symptoms.includes("S-STEP")) {
    out.push({
      ...row("ST5-W5-50", "W5-50", "Steps", `${wid}:gap`),
      label: `The steps go ${gap.orders.join(", ")}: the run ends after step ${gap.endsAfter}`,
      status: "fail",
      reason: `The 5.x player moves only to the step with order + 1; "${name}" has no step ${gap.endsAfter + 1}, so the run ends as done after step ${gap.endsAfter}.`,
      fix: "In Studio, renumber the steps without a gap and publish.",
    });
  }
  const workflows = records(jsonOf(input.evidence, "workflow.json"));
  steps.forEach((step) => {
    const sid = text(step.id) ?? String(step.order);
    const label = `Step ${String(step.order)}`;
    const element = isRec(step.element) ? step.element : {};
    if (step.stepType === "ATTACHED") {
      out.push({
        ...row("ST5-W5-43", "W5-43", "Element", sid),
        label: `${label}: element (${text(element.identificationType) ?? "?"}) decided by the selector check`,
        status: "unknown",
        reason:
          "The element is found behind the screen-token gate with a container score of 0.75 or more; the selector check decides it on the page.",
      });
      if (
        Array.isArray(element.iframesPath) &&
        element.iframesPath.length > 0
      ) {
        out.push(
          {
            ...row("ST5-W5-44", "W5-44", "Element", sid),
            label: `${label} is inside ${element.iframesPath.length} frame level(s)`,
            status: "unknown",
            reason: "Each frame level must match a ready, rendered frame.",
          },
          {
            ...row("ST5-W5-76", "W5-76", "Steps", sid),
            label: `${label}: a broken step in a frame may not recover by itself`,
            status: "unknown",
            candidate: true,
            reason:
              "The broken-step card is set in the main window and recovery looks for the element in the main document only (read from code, not confirmed).",
          },
        );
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
    // W5-45 / W5-46 (ipc.service.ts:330-365; a2d73e67 workflowWaitTime).
    const optional = step.enableOptional === true;
    out.push({
      ...row(
        optional ? "ST5-W5-46" : "ST5-W5-45",
        optional ? "W5-46" : "W5-45",
        "Steps",
        sid,
      ),
      label: optional
        ? `${label} is optional: skipped after ${Number(step.optionalTimeOut) || 0} s`
        : `${label}: shown as broken after 5 s without its element (newer players: the workflow wait time)`,
      status: "info",
    });
    // W5-49: an unknown advance-on reads as Next.
    const advance = Array.isArray(step.advanceOn)
      ? step.advanceOn.map(String)
      : [];
    const unknown = advance.filter((a) => !ADVANCE.has(a));
    if (unknown.length > 0) {
      out.push({
        ...row("ST5-W5-49", "W5-49", "Steps", sid),
        label: `${label}: advance "${unknown.join(", ")}" reads as Next`,
        status: "unknown",
        candidate: true,
        reason: `${label}'s advance-on value ${unknown.join(", ")} is not one the player knows, so it waits for Next instead.`,
      });
    }
    // W5-51, W5-66, W5-67: split steps.
    if (step.stepType === "SPLIT" || isRec(step.splitStep)) {
      const engine = records((isRec(step.rules) ? step.rules : {}).engine);
      const action = engine
        .map((e) => (isRec(e.ruleAction) ? e.ruleAction : {}))
        .find((a) => a.type === "SPLIT_STEP");
      const tool = isRec(action?.toolDetails) ? action.toolDetails : {};
      const toolId = text(tool.toolId);
      out.push({
        ...row("ST5-W5-51", "W5-51", "Steps", sid),
        label: `${label} is a split: its rule is tried 5 times, 1 s apart`,
        status: "info",
      });
      if (
        action &&
        !action.endWorkflow &&
        toolId &&
        toolId !== wid &&
        !workflows.some(
          (w) => text(w.sourceId) === toolId || text(w.id) === toolId,
        )
      ) {
        out.push({
          ...row("ST5-W5-66", "W5-66", "Steps", sid),
          label: `${label} hands off to a workflow that is not published`,
          status: "fail",
          reason: `${label}'s split hands off to workflow ${toolId}, which is not in workflow.json, so the run stays on the split step.`,
          fix: "In Studio, publish the target workflow or change the split's target, and publish.",
        });
      }
      const jumpTo = text(tool.stepId);
      if (
        action &&
        !action.endWorkflow &&
        toolId === wid &&
        jumpTo &&
        !steps.some((s) => text(s.id) === jumpTo)
      ) {
        out.push({
          ...row("ST5-W5-67", "W5-67", "Steps", sid),
          label: `${label} jumps to a step that does not exist: the run restarts`,
          status: "fail",
          reason: `${label}'s split jumps to step ${jumpTo}, which "${name}" no longer has, so the player restarts at the entry step instead.`,
          fix: "In Studio, point the split at an existing step and publish.",
        });
      }
    }
  });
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
  return out;
}

/** Item info rows (W5-24, K5-07). */
function itemFindings(
  workflow: Rec | undefined,
  input: Workflow5xInput,
): Finding[] {
  const out: Finding[] = [
    {
      ...row("LI5-W5-24", "W5-24", "Item", "completed"),
      label: "Completed workflows stay listed",
      status: "info",
    },
  ];
  const labels = records(jsonOf(input.evidence, "labels.json"));
  if (workflow && labels.length > 0) {
    const holding = labels.filter((l) =>
      JSON.stringify(l).includes(String(workflow.sourceId)),
    );
    if (holding.length > 0) {
      out.push({
        ...row("LI5-K5-07", "K5-07", "Item", text(workflow.id) ?? ""),
        label: `Listed under the label ${holding.map((l) => text(l.name) ?? String(l.id)).join(", ")}, not the main list`,
        status: "info",
      });
    }
  }
  return out;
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
        label:
          features?.aiAssistant === false || features?.reminders === false
            ? `Widget tabs hidden: ${[features?.aiAssistant === false ? "Ask Dapty" : "", features?.reminders === false ? "reminders" : ""].filter(Boolean).join(", ")}`
            : "Widget tabs: shown (a self-hosted player turns Ask Dapty off)",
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

export function runWorkflow5x(input: Workflow5xInput): GroupOutput {
  const wanted = new Set(groupsForVersion(input.symptoms, V));
  const items = records(jsonOf(input.evidence, "workflow.json"));
  const matches = input.query ? resolveItems(items, input.query) : [];
  const workflow = matches.length === 1 ? matches[0] : undefined;
  const name = workflow
    ? (text((records(workflow.locales)[0] ?? {}).name) ??
      text(workflow.sourceId) ??
      "?")
    : (input.query ?? "");
  const launching = input.symptoms.includes("S-LAUNCH");
  const stepping = input.symptoms.includes("S-STEP");
  const all: Finding[] = [
    ...loadFindings(input),
    ...(input.symptoms.includes("S-LIST") ? itemFindings(workflow, input) : []),
    ...(launching ? launchFindings(input, workflow, name) : []),
    ...(workflow && (launching || stepping)
      ? stepFindings(input, workflow, name)
      : []),
    ...(input.symptoms.includes("S-AUTO")
      ? historyFindings(input, workflow)
      : []),
    ...contextFindings(input, workflow),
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
    const base = [
      "app-data.json",
      "application-locales.json",
      "theme.json",
      "workflow.json",
    ];
    const steps = context?.itemId ? [`workflow-${context.itemId}.json`] : [];
    switch (symptom) {
      case "S-LIST":
        return [...base, "labels.json"];
      case "S-AUTO":
        // The user's file is read by `case-run/user-file.ts` with the intake's user ID.
        return base;
      case "S-LAUNCH":
      case "S-STEP":
        return [...base, "rule.json", ...steps];
      default:
        return [];
    }
  },
  run: runWorkflow5x,
};
