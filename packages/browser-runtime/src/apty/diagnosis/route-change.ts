/**
 * In-page navigation (SPA route changes) after the page loaded, for a
 * workflow, tooltip, launcher, announcement or validation whose gates read
 * the page's address. The Agent decides rules on
 * the address the tab has now; the players may still hold the result for
 * the address the page had before, because neither re-runs its rules on an
 * address change:
 *
 * - 5.x (apty-dap `packages/` @719b998): the main-world history observer
 *   reports pushState, replaceState, popstate and hashchange
 *   (`libs/client/rules-evaluation/src/main-world/history-change-observer.ts:20-48`),
 *   and that only re-checks the widget restriction
 *   (`apps/player/src/main-content-script/messaging/window-ipc.service.ts:58`).
 *   Rules, all mapped to run on DOM change (`tool-items/rule-engine/rule.mapper.ts:9`),
 *   run again after a DOM change (`messaging/tool-items-ipc.service.ts:172-174`),
 *   after a change in a storage or window value a rule reads, looked at
 *   every 500 ms (`rules-evaluation/src/main-world/storage-observer.service.ts:14,52-59`),
 *   and every 5 s only when a rule reads the date or the user's activity
 *   (`rules-evaluation/src/evaluation/rule-evaluation.service.ts:19,178-184`).
 * - 4.x (apty-assist `player3.0/src/` @149cfc0): no history hook for
 *   content; hashchange feeds analytics and the frame check of iframes only
 *   (`services/url-hash-change.enroll.ts:7`, `services/iframe.enroll.ts:43`).
 *   Pages (URI patterns) and rules are checked again after a DOM change
 *   (`services/frame.enroll.ts:31-35`, `components/app/rule-engine/rule-engine.effects.ts:86-91`;
 *   mutations debounced 100 ms, `services/dom-tracking.service.ts:94-99`),
 *   and the running flow's current step is not reset: it is looked for on
 *   every DOM change and every 1-2 s (`services/play-flow.service.ts:238-266`),
 *   so a step of the new screen is found there, and one of the earlier
 *   screen is looked for until its wait ends the run
 *   (`components/tools-ui/play-flow/play-flow.effects.ts:300`).
 *
 * A row is raised only when a part that moved is one the gate reads.
 */
import {
  type AptyVersion,
  changedIn4x,
  SPA_RERUN_FROM,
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
import { flowStepsFile, resolveFlows } from "./content-not-visible-4x.js";
import { elementWhere4x, framePath4x } from "./element-frames-4x.js";
import { isMilestone4x } from "./frames-4x.js";
import { namedItem4x } from "./item-gates-4x.js";
import { itemRulesOf } from "./item-rules.js";
import {
  fileOf,
  isRec,
  jsonOf,
  labelOf,
  type Rec,
  records,
  resolveItems,
  text,
} from "./pack-kit.js";
import {
  asksClient,
  clientVersionOf4x,
  type PageFacts4x,
  resumedRun,
  unknownRelease4x,
} from "./page-facts-4x.js";
import type { ContentKind, ItemRule, RuleId } from "./types.js";

export type RoutePart = "path" | "search" | "hash";

/** The parts of the top page's address that changed since its document loaded. */
export type RouteMoved = readonly RoutePart[];

const PART_TEXT: Record<RoutePart, string> = {
  path: "path",
  search: "query",
  hash: "hash",
};

const FLOW_SYMPTOMS: readonly SymptomId[] = [
  "S-LIST",
  "S-LAUNCH",
  "S-AUTO",
  "S-STEP",
];

/** The symptoms that start or follow a run, which read its pages and its steps. */
const RUN_SYMPTOMS: readonly SymptomId[] = ["S-LAUNCH", "S-STEP"];

/** The content an address change can leave stale besides workflows, by its symptom. */
const TOOLS: Partial<Record<SymptomId, ContentKind>> = {
  "S-TOOLTIP": "tooltip",
  "S-LAUNCHER": "launcher",
  "S-ANNOUNCE": "announcement",
  "S-VALIDATION": "validation",
};

const toolOf = (symptoms: readonly SymptomId[]) =>
  symptoms.map((s) => TOOLS[s]).find((kind) => kind !== undefined);

const wanted = (symptoms: readonly SymptomId[]) =>
  symptoms.some((s) => FLOW_SYMPTOMS.includes(s));

const ofRun = (symptoms: readonly SymptomId[]) =>
  symptoms.some((s) => RUN_SYMPTOMS.includes(s));

const partsText = (moved: RouteMoved) =>
  moved.map((p) => PART_TEXT[p]).join(", ");

const quoted = (names: readonly string[]) =>
  names.map((n) => `"${n}"`).join(", ");

const NAVIGATED = (moved: RouteMoved) =>
  `The page's address (${partsText(moved)}) changed after it loaded, without a new page load (in-page navigation).`;

const ANY_PART: readonly RoutePart[] = ["path", "search", "hash"];

/** The address parts each 5.x page key is built from (`libs/client/rules-engine/src/helpers/page.ts:17-40`). */
const URL_PARTS_5X: Record<string, readonly RoutePart[]> = {
  url: ANY_PART,
  path: ["path"],
  search: ["search"],
  params: ["search"],
  hash: ["hash"],
};

const URL_KEY_5X = /^page\.(url|path|search|hash|params)(?:\.|$)/;

const movedFor = (moved: RouteMoved, parts: readonly RoutePart[] = []) =>
  parts.some((p) => moved.includes(p));

/** Whether a 5.x condition type reads a part of the address that moved. */
const readsMoved5x = (type: string, moved: RouteMoved) =>
  movedFor(moved, URL_PARTS_5X[URL_KEY_5X.exec(type)?.[1] ?? ""]);

/** Whether a 5.x rule's condition reads the date or the user's activity, which starts the player's 5 s timer. */
function readsTime5x(node: unknown): boolean {
  if (!isRec(node)) return false;
  if (Array.isArray(node.children)) return node.children.some(readsTime5x);
  const left = isRec(node.left) ? node.left : undefined;
  return (
    left?.kind === "var" &&
    (left.source === "dateTime" ||
      (left.source === "userActivity" && left.key === "lastActivityTime"))
  );
}

interface RoutePage5x {
  routeMoved?: RouteMoved;
}

/** @internal */
export interface Route5xInput extends GroupInputBase {
  page: RoutePage5x;
}

const RESULT_TEXT = (r: ItemRule["result"]) =>
  r === true ? "true" : r === false ? "false" : "not decided";

/** @internal */
export function runRouteChange5x(input: Route5xInput): GroupOutput {
  const moved = input.page.routeMoved;
  const kind = wanted(input.symptoms) ? "workflow" : toolOf(input.symptoms);
  if (!moved?.length || !input.query || !kind) {
    return { rows: [], causes: [] };
  }
  const [item, ...others] = resolveItems(
    records(jsonOf(input.evidence, `${kind}.json`)),
    input.query,
  );
  if (!item || others.length > 0) return { rows: [], causes: [] };
  const byUrl = (itemRulesOf(input.evidence, kind, input.query) ?? []).filter(
    (r) => r.conditions.some((c) => readsMoved5x(c.type, moved)),
  );
  if (byUrl.length === 0) return { rows: [], causes: [] };
  const name = labelOf(item);
  const ticking = records(jsonOf(input.evidence, "rule.json")).some((r) =>
    readsTime5x(r.definition),
  );
  const names = quoted(byUrl.map((r) => r.name));
  const finding: Finding = {
    ruleId: "SPA5-01" as RuleId,
    condition: "SPA5-01",
    group: "Rules",
    subject: text(item.sourceId) ?? name,
    label: `The address changed after the page loaded, and ${byUrl.length} rule(s) of "${name}" read it`,
    status: "unknown",
    candidate: true,
    reason: `${NAVIGATED(moved)} The 5.x player re-checks only its widget restriction on an address change. It runs its rules again after a change in the page's content, after a change in a storage or window value a rule reads (looked at every 500 ms)${ticking ? ", and every 5 s because a rule reads the date or the user's activity" : "; no rule reads the date or the user's activity, so no 5 s timer runs"}. Until then ${names} keep the result for the earlier address; the Agent decided them on the current one.`,
    fix: `Reload the page on this address. If "${name}" then behaves, the rule result was left from the earlier address; Apty updates it on the next change in the page's content.`,
    evidence: [
      `address changed since load: ${partsText(moved)}`,
      ...byUrl.map(
        (r) =>
          `rule (${r.role}) "${r.name}" reads ${[...new Set(r.conditions.map((c) => c.type).filter((t) => readsMoved5x(t, moved)))].join(", ")}; here ${RESULT_TEXT(r.result)}`,
      ),
    ],
  };
  return collect("5.x", [finding]);
}

export const routeChange5x: CheckGroupPack<Route5xInput> = {
  id: "route-change-5x",
  version: "5.x",
  groups: ["Rules"],
  files: (version: AptyVersion, symptom: SymptomId, context?: FilesContext) =>
    version === "5.x" && TOOLS[symptom]
      ? [`${TOOLS[symptom]}.json`, "rule.json", "segment.json"]
      : version === "5.x" && FLOW_SYMPTOMS.includes(symptom)
        ? [
            "workflow.json",
            "rule.json",
            "segment.json",
            ...(context?.itemId && RUN_SYMPTOMS.includes(symptom)
              ? [`workflow-${context.itemId}.json`]
              : []),
          ]
        : [],
  run: runRouteChange5x,
};

/**
 * The address parts each 4.x page function reads, by its name
 * (`react-components/new_rules_engine/src/utils/types.ts:59-60,534-538`);
 * the evaluator itself is an external package.
 */
const URL_FUNCTIONS_4X: Record<string, readonly RoutePart[]> = {
  getPageURL: ANY_PART,
  getPagePath: ["path"],
  getPageSearch: ["search"],
  getPageParameters: ["search"],
  getPageHash: ["hash"],
};

/** Whether a 4.x rule's expressions call a page function that reads a part of the address that moved. */
function readsMoved4x(node: unknown, moved: RouteMoved, depth = 0): boolean {
  if (depth > 20 || node === null || typeof node !== "object") return false;
  if (Array.isArray(node)) {
    return node.some((n) => readsMoved4x(n, moved, depth + 1));
  }
  const rec = node as Rec;
  if (
    typeof rec.name === "string" &&
    Object.hasOwn(URL_FUNCTIONS_4X, rec.name) &&
    movedFor(moved, URL_FUNCTIONS_4X[rec.name])
  ) {
    return true;
  }
  return Object.values(rec).some((v) => readsMoved4x(v, moved, depth + 1));
}

/** @internal */
export type RoutePage4x = Pick<
  PageFacts4x,
  | "routeMoved"
  | "sessionFractions"
  | "elements"
  | "frames"
  | "shadow"
  | "mode"
  | "snippet"
>;

/** @internal */
export interface Route4xInput extends GroupInputBase {
  page: RoutePage4x;
}

function urlRules4x(
  evidence: GroupInputBase["evidence"],
  flow: Rec,
  moved: RouteMoved,
): Rec[] {
  const ids = new Set(
    [
      flow.attachedRule,
      ...records(flow.stepsAttachedRules).map((s) => s.attachedRule),
    ].flatMap((a) => (isRec(a) && a.id != null ? [String(a.id)] : [])),
  );
  return records(jsonOf(evidence, "rules.json")).filter(
    (r) => ids.has(String(r.id)) && readsMoved4x(r.rule, moved),
  );
}

function uriPages4x(
  evidence: GroupInputBase["evidence"],
  steps: readonly Rec[],
): Rec[] {
  const ids = new Set(
    steps
      .filter((s) => isMilestone4x(s) && s.formId != null)
      .map((s) => String(s.formId)),
  );
  return records(jsonOf(evidence, "form.json")).filter(
    (f) => ids.has(String(f.id)) && Number(f.frameIdentificationType) === 3,
  );
}

type StepHere = "found" | "absent" | "unknown";

/** Whether the running step's element is on this page, from the same reads the flow rows use. */
function stepHere4x(page: RoutePage4x, step: Rec | undefined): StepHere {
  if (!step) return "unknown";
  if (step.stepType === "Floating") return "found";
  const id = String(step.id);
  const isFound = (state: string | undefined) =>
    state === "present" || state === "not_visible";
  const shadow = page.shadow?.[id];
  if (isFound(shadow?.state)) return "found";
  const located = elementWhere4x(page, id, framePath4x(step));
  if (located.kind === "unprobed") return "unknown";
  if (located.kind === "no-frame") {
    return located.why === "silent" ? "unknown" : "absent";
  }
  if (isFound(located.state)) return "found";
  const inShadow = (shadow?.openMatches ?? 0) + (shadow?.closedMatches ?? 0);
  const elsewhere = located.kind === "top" && located.inFrame !== undefined;
  return located.state === "absent" && !elsewhere && inShadow === 0
    ? "absent"
    : "unknown";
}

const nameOf = (r: Rec) => text(r.name) ?? String(r.id);

const watches4x = (rerun: ReturnType<typeof changedIn4x>, release?: string) =>
  rerun === "after"
    ? `Client ${release} runs its rules again on an address change, but checks its pages again only after a change in the page's content.`
    : rerun === "before"
      ? "The 4.x player watches no address change for its content: it checks its pages and runs its rules again only after a change in the page's content."
      : `The 4.x player checks its pages again only after a change in the page's content. Its rules too before Client ${SPA_RERUN_FROM}; from then on they run again on an address change${unknownRelease4x(release)}.`;

const RELOAD_4X = (name: string) =>
  `Reload the page on this address. If "${name}" then behaves, the player's result was left from the earlier address; it updates on the next change in the page's content.`;

/**
 * A tooltip, launcher, announcement or validation: its own rule sets its
 * Show or Hide on each rule run (`rule-engine.helpers.ts:45-68@rc-4.29.20`),
 * and its page (`formId`) is active or not as the last frame check left it.
 */
function toolRouteChange4x(
  input: Route4xInput,
  kind: ContentKind,
  moved: RouteMoved,
): GroupOutput {
  const item = namedItem4x(
    records(jsonOf(input.evidence, `${kind}.json`)),
    input.query,
  );
  if (!item) return { rows: [], causes: [] };
  const release = clientVersionOf4x(input.evidence, input.page);
  const rerun = changedIn4x(release, SPA_RERUN_FROM);
  const rules =
    rerun === "after" ? [] : urlRules4x(input.evidence, item, moved);
  const pages = records(jsonOf(input.evidence, "form.json")).filter(
    (f) =>
      item.formId != null &&
      String(f.id) === String(item.formId) &&
      Number(f.frameIdentificationType) === 3,
  );
  if (rules.length === 0 && pages.length === 0) return { rows: [], causes: [] };
  const name = nameOf(item);
  const said = [
    rules.length > 0
      ? `Until then its rule(s) ${quoted(rules.map(nameOf))} keep the result for the earlier address.`
      : "",
    pages.length > 0
      ? `Its page ${quoted(pages.map(nameOf))} matches the address by pattern and is tested again only then.`
      : "",
  ].filter(Boolean);
  const finding: Finding = {
    ruleId: "SPA4-01" as RuleId,
    condition: "SPA4-01",
    group: "Rules",
    subject: String(item.id),
    ...asksClient(rerun, release, input.page.mode),
    label: `The address changed after the page loaded, and the ${kind} "${name}" depends on it`,
    status: "unknown",
    candidate: true,
    reason: `${NAVIGATED(moved)} ${watches4x(rerun, release)} ${said.join(" ")}`,
    fix: RELOAD_4X(name),
    evidence: [
      `address changed since load: ${partsText(moved)}`,
      ...rules.map((r) => `rules.json: "${nameOf(r)}" reads the page address`),
      ...pages.map((f) => `form.json: "${nameOf(f)}" is a URI page`),
    ],
  };
  return collect("4.x", [finding]);
}

/** @internal */
export function runRouteChange4x(input: Route4xInput): GroupOutput {
  const moved = input.page.routeMoved;
  if (!moved?.length || !input.query) return { rows: [], causes: [] };
  if (!wanted(input.symptoms)) {
    const kind = toolOf(input.symptoms);
    return kind
      ? toolRouteChange4x(input, kind, moved)
      : { rows: [], causes: [] };
  }
  const [flow, ...others] = resolveFlows(
    records(jsonOf(input.evidence, "flow.json")),
    input.query,
  );
  if (!flow || others.length > 0) return { rows: [], causes: [] };
  const id = String(flow.id);
  const stepsFile = fileOf(input.evidence, flowStepsFile(id));
  const steps = stepsFile.status === "ok" ? records(stepsFile.json) : [];
  const rules = urlRules4x(input.evidence, flow, moved);
  const launching = ofRun(input.symptoms);
  const pages = launching ? uriPages4x(input.evidence, steps) : [];
  const run = launching ? resumedRun(input.page.sessionFractions) : undefined;
  const ours = run?.flowId === id ? run : undefined;
  const stepIndex = ours?.stepId
    ? steps.findIndex((s) => String(s.id) === ours.stepId)
    : -1;
  const here = ours ? stepHere4x(input.page, steps[stepIndex]) : undefined;
  const running = here === "found" ? undefined : ours;
  if (rules.length === 0 && pages.length === 0 && !running) {
    return { rows: [], causes: [] };
  }
  const name = flowLabel(flow);
  const stepText =
    stepIndex >= 0 ? `step ${stepIndex + 1}` : "its current step";
  const release = clientVersionOf4x(input.evidence, input.page);
  const rerun = changedIn4x(release, SPA_RERUN_FROM);
  if (rerun === "after" && pages.length === 0 && !running) {
    return { rows: [], causes: [] };
  }
  const stale = rerun === "after" ? [] : rules;
  const said = [
    stale.length > 0
      ? `Until then the rule(s) ${quoted(stale.map(nameOf))} keep the result for the earlier address.`
      : "",
    pages.length > 0
      ? `The milestone page(s) ${quoted(pages.map(nameOf))} match the address by pattern and are tested again only then.`
      : "",
    running
      ? `The run of "${name}" in this tab is not reset on an address change, and ${here === "absent" ? `${stepText}'s element is not on this page` : `the Agent could not tell whether ${stepText}'s element is on this page`}. If ${stepText} belongs to the earlier screen, the player keeps looking for its element; if it is required, the run fails when its wait ends.`
      : "",
  ].filter(Boolean);
  const finding: Finding = {
    ruleId: "SPA4-01" as RuleId,
    condition: "SPA4-01",
    group: running ? "Steps" : "Rules",
    subject: id,
    ...asksClient(rerun, release, input.page.mode),
    label: running
      ? `The address changed after the page loaded, while "${name}" runs at ${stepText}`
      : `The address changed after the page loaded, and "${name}" depends on it`,
    status: "unknown",
    candidate: true,
    reason: `${NAVIGATED(moved)} ${watches4x(rerun, release)} ${said.join(" ")}`,
    fix: running
      ? `Start "${name}" again on this screen, or reload the page here. If it then plays, the run was left at a step of the earlier screen.`
      : RELOAD_4X(name),
    evidence: [
      `address changed since load: ${partsText(moved)}`,
      ...stale.map((r) => `rules.json: "${nameOf(r)}" reads the page address`),
      ...pages.map((f) => `form.json: "${nameOf(f)}" is a URI page`),
      ...(running
        ? [
            `saved run: flow ${id}, step ${running.stepId ?? "?"}; its element here: ${here}`,
          ]
        : []),
    ],
  };
  return collect("4.x", [finding]);
}

const flowLabel = (flow: Rec): string => {
  const name = flow.name;
  if (typeof name === "string" && name.trim()) return name;
  if (isRec(name)) {
    const first = Object.values(name).find(
      (v) => typeof v === "string" && v.trim(),
    );
    if (typeof first === "string") return first;
  }
  return String(flow.id);
};

export const routeChange4x: CheckGroupPack<Route4xInput> = {
  id: "route-change-4x",
  version: "4.x",
  groups: ["Rules", "Steps"],
  files: (version: AptyVersion, symptom: SymptomId, context?: FilesContext) =>
    version === "4.x" && TOOLS[symptom]
      ? [`${TOOLS[symptom]}.json`, "rules.json", "form.json"]
      : version === "4.x" && FLOW_SYMPTOMS.includes(symptom)
        ? [
            "flow.json",
            "rules.json",
            ...(RUN_SYMPTOMS.includes(symptom)
              ? [
                  "form.json",
                  ...(context?.itemId ? [flowStepsFile(context.itemId)] : []),
                ]
              : []),
          ]
        : [],
  run: runRouteChange4x,
};
