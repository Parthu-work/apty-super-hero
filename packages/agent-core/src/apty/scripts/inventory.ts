/**
 * The customer scripts in a case's content files, each with what the player
 * does with it (SE flow WP16, item 1): how it wraps it, whether it waits for
 * a sync result, what the result must be, and whether `apty` and the page's
 * own globals are there. Listed: 5.x rule `customScript`, element
 * `CUSTOM_SCRIPT`, step CTA, DOM_CHANGE and APPLICATION_LOAD application
 * scripts and the `domConfig` functions; 4.x rule `customScriptPool`, type-2
 * element scripts, `step.script`, `segment-js.js` and `custom-js.js`; and
 * the element, click and validator scripts of the tooltips, launchers and
 * validations in the files given.
 */
import type { AptyVersion } from "../content-source.js";
import {
  type Change5x,
  changedIn5x,
  RULE_FAILS_ALONE_FROM,
} from "../releases.js";
import {
  type Change4x,
  changedIn4x,
  SVAL_FROM,
  WINDOW_VARIABLES_FROM,
} from "../releases-4x.js";
import type { WrapperId } from "./parse.js";

export type ScriptKind =
  | "rule"
  | "element"
  | "click"
  | "step"
  | "segment"
  | "activity"
  | "augmentation"
  | "load"
  | "app"
  | "validator"
  | "domConfig";

export interface ScriptEntry {
  id: string;
  version: AptyVersion;
  kind: ScriptKind;
  /** What the SE recognises: "Rule "Is manager"", "Step 3 of flow-12.json". */
  owner: string;
  field: string;
  file: string;
  source: string;
  /** The published script is not text, so the player drops the entry. */
  notText?: true;
  wrapper: WrapperId;
  /** The player reads the result at once: a Promise is not awaited. */
  sync: boolean;
  /** What the result must be, if anything. */
  result?: "boolean" | "element" | "object";
  /** The player calls it with no `apty`. */
  aptyAbsent?: boolean;
  /** 5.x APPLICATION_LOAD: the top frame's run gets `apty`, each iframe's does not. */
  aptyTopOnly?: boolean;
  /** 5.x rule scripts: whether a rule that gets no answer is false on its own or stops the whole pass (RULE_FAILS_ALONE_FROM). */
  ruleFailsAlone?: Change5x;
  /** 4.x Extension mode: the Client reads the content host's not-found answer as no script. */
  notFoundBlanked?: boolean;
  /** It runs in the extension's isolated world, where the page's own globals are undefined. */
  isolated?: boolean;
  /** 4.x injected with the isolation bundle: a step script runs in the player's own frame, whose window and document are not the page's. */
  aptyFrame?: boolean;
  /** 4.x injected: whether the isolation bundle runs it in the player's own frame is not known. */
  worldUnknown?: boolean;
  /**
   * 4.x injected without the isolation bundle: it runs in the player's Sval
   * in the page, whose window is a copy made when the player loaded, so page
   * values set later are undefined to it (sval 0.4.8; R2-P1).
   */
  svalPage?: boolean;
  /**
   * 4.x injected with the isolation bundle, from SVAL_FROM (a segment script:
   * from WINDOW_VARIABLES_FROM): it runs in the
   * player's own frame with the page's `window` and `document` passed in, so
   * only a bare page name is undefined to it.
   */
  windowGiven?: boolean;
  /** 4.x injected, Client release not known: whether the page's Function or, from SVAL_FROM, the player's ES2018 Sval runs it. */
  engineUnknown?: boolean;
  /** Its result is sent to the player, so it must be a plain object. */
  sentToPlayer?: boolean;
  /** 5.x DOM_CHANGE: only a record result is merged into `window.aptyAugmentation`. */
  mergedAsRecord?: boolean;
  /** 5.x application scripts in Extension mode: a `window.x = …` lands in the isolated world, which the page never sees. */
  writesIsolated?: boolean;
  /** 4.x step scripts: how many steps of the flow are not decision points (`letzNavApi.flow.goto` counts these). */
  flowSteps?: number;
}

export interface InventoryFile {
  name: string;
  json?: unknown;
  text?: string;
}

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const recs = (v: unknown): Rec[] => (Array.isArray(v) ? v.filter(isRec) : []);
const str = (v: unknown): string | undefined =>
  typeof v === "string" ? v : undefined;

/** Every `customScript` condition in a 5.x rule's tree: its key is the script. */
function ruleScripts5x(node: unknown, out: string[]): string[] {
  if (!isRec(node)) return out;
  const left = node.left;
  if (
    node.type === "condition" &&
    isRec(left) &&
    left.source === "customScript" &&
    typeof left.key === "string"
  ) {
    out.push(left.key);
  }
  for (const child of recs(node.children)) ruleScripts5x(child, out);
  return out;
}

/** The functions the 5.x player revives from `domConfig` on every element lookup (`application.mapper.ts:11-33`). */
const DOM_CONFIG_FUNCTIONS = [
  "screenTokenFunction",
  "partialSelectorsFunction",
  "ignoreSelectorIdFunction",
  "ignoreSelectorClassFunction",
] as const;

const TOOL_FILES = {
  "tooltip.json": "Tooltip",
  "launcher.json": "Launcher",
  "validation.json": "Validation",
} as const;

/** The files whose scripts are listed only for the item the SE named. */
export const TOOL_SCRIPT_FILES = Object.keys(TOOL_FILES);

/** The tooltips, launchers and validations in the files, each with its kind's noun and name. */
function toolItems(files: readonly InventoryFile[]) {
  return files.flatMap((file) => {
    const noun = TOOL_FILES[file.name as keyof typeof TOOL_FILES];
    if (!noun) return [];
    return recs(file.json).map((item, index) => ({
      file: file.name,
      item,
      // The item's place in its file, as `stepOf4x` reads it back.
      n: index + 1,
      owner: `${noun} "${str(item.name) ?? String(item.sourceId ?? item.id ?? "?")}"`,
    }));
  });
}

function toolScripts5x(
  files: readonly InventoryFile[],
  world: Pick<ScriptEntry, "isolated">,
): ScriptEntry[] {
  return toolItems(files).flatMap(({ file, item, n, owner }) => {
    const base = { version: "5.x" as const, owner, file, ...world };
    const out: ScriptEntry[] = [];
    const element = item.element;
    if (
      isRec(element) &&
      element.identificationType === "CUSTOM_SCRIPT" &&
      typeof element.customScript === "string"
    ) {
      out.push({
        ...base,
        id: `5x:element:${file}:${n}`,
        kind: "element",
        field: "element custom script",
        source: element.customScript,
        wrapper: "sync-5x",
        sync: true,
        result: "element",
        aptyAbsent: true,
      });
    }
    const action = item.launcherAction;
    if (
      isRec(action) &&
      action.launcherType === "CUSTOM_SCRIPT" &&
      typeof action.script === "string"
    ) {
      out.push({
        ...base,
        id: `5x:click:${file}:${n}`,
        kind: "click",
        field: "click script",
        source: action.script,
        wrapper: "async-5x",
        sync: false,
      });
    }
    if (
      item.isCustomScriptValidatorEnabled === true &&
      typeof item.customScriptValidator === "string"
    ) {
      out.push({
        ...base,
        id: `5x:validator:${file}:${n}`,
        kind: "validator",
        field: "custom validator",
        source: item.customScriptValidator,
        wrapper: "validator-5x",
        sync: true,
        result: "boolean",
        aptyAbsent: true,
      });
    }
    return out;
  });
}

function inventory5x(
  files: readonly InventoryFile[],
  mode: "extension" | "injected" | undefined,
  ruleFailsAlone: Change5x,
): ScriptEntry[] {
  const out: ScriptEntry[] = [];
  // Element and click scripts run in the content script's Sval in Extension
  // mode (sval-interpreter.ts:16-38, element-identification.ts:81-94,
  // tool-items-ipc.service.ts:185,239@719b998a), where the page's own
  // globals are not defined.
  const contentScript = mode === "extension" ? { isolated: true } : {};
  const rules = files.find((f) => f.name === "rule.json");
  for (const rule of recs(rules?.json)) {
    const name = str(rule.name) ?? str(rule.id) ?? "?";
    ruleScripts5x(rule.definition, []).forEach((source, at) => {
      out.push({
        id: `5x:rule:${str(rule.id) ?? name}:${at}`,
        version: "5.x",
        kind: "rule",
        owner: `Rule "${name}"`,
        field: "custom script",
        file: "rule.json",
        source,
        wrapper: "async-5x",
        // The player awaits a rule script, so async is fine there.
        sync: false,
        result: "boolean",
        aptyAbsent: true,
        ruleFailsAlone,
        // Injected, the player and its Sval run in the page's own world.
        ...contentScript,
      });
    });
  }
  for (const file of files) {
    if (!/^workflow-[\w-]+\.json$/.test(file.name)) continue;
    for (const step of recs(file.json)) {
      const order = typeof step.order === "number" ? step.order : "?";
      const element = step.element;
      if (
        isRec(element) &&
        element.identificationType === "CUSTOM_SCRIPT" &&
        typeof element.customScript === "string"
      ) {
        out.push({
          id: `5x:element:${file.name}:${order}`,
          version: "5.x",
          kind: "element",
          owner: `Step ${order} of ${file.name}`,
          field: "element custom script",
          file: file.name,
          source: element.customScript,
          wrapper: "sync-5x",
          sync: true,
          result: "element",
          // SvalInterpreter.executeScript passes nothing (sval-interpreter.ts:37).
          aptyAbsent: true,
          ...contentScript,
        });
      }
      recs(step.ctas).forEach((cta, at) => {
        if (
          cta.launcherType !== "CUSTOM_SCRIPT" ||
          typeof cta.script !== "string"
        ) {
          return;
        }
        out.push({
          id: `5x:click:${file.name}:${order}:${at}`,
          version: "5.x",
          kind: "click",
          owner: `Step ${order} of ${file.name}, button ${at + 1}`,
          field: "click script",
          file: file.name,
          source: cta.script,
          wrapper: "async-5x",
          sync: false,
          ...contentScript,
        });
      });
    }
  }
  out.push(...toolScripts5x(files, contentScript));
  // DOM_CHANGE scripts: awaited, and only a record is merged into the
  // augmentation (player-rule-evaluation.bindings.ts:150-183@3f3adba).
  // APPLICATION_LOAD scripts run once in the top frame, with apty
  // (ioc.ts:38-49), and once in each iframe, without it
  // (tool-items-content-script/src/iframe/messaging/ipc.service.ts:376-378).
  // Both run in the content script's isolated world in Extension mode
  // (script-runner.ts:5-21).
  const extension = mode === "extension";
  const writesIsolated = extension ? { writesIsolated: true } : {};
  const scripts = files.find((f) => f.name === "application-script.json");
  for (const script of recs(scripts?.json)) {
    const load = script.executeOn === "APPLICATION_LOAD";
    if (script.executeOn !== "DOM_CHANGE" && !load) continue;
    const content = str(script.scriptContent);
    const name = str(script.name) ?? str(script.id) ?? "?";
    out.push({
      id: `5x:${load ? "load" : "augmentation"}:${str(script.id) ?? name}`,
      version: "5.x",
      kind: load ? "load" : "augmentation",
      owner: `Application script "${name}"`,
      field: load ? "APPLICATION_LOAD script" : "DOM_CHANGE script",
      file: "application-script.json",
      source: content ?? "",
      ...(content === undefined ? { notText: true as const } : {}),
      wrapper: "async-5x",
      sync: false,
      ...(load ? { aptyTopOnly: true } : { mergedAsRecord: true }),
      ...writesIsolated,
      // Their reads too: page globals only through apty.getWindowVar (script-runner.ts:5-21).
      ...(extension ? { isolated: true } : {}),
    });
  }
  const appData = files.find((f) => f.name === "app-data.json");
  const config = isRec(appData?.json) ? appData.json.config : undefined;
  const domConfig = isRec(config) ? config.domConfig : undefined;
  for (const field of DOM_CONFIG_FUNCTIONS) {
    const source = isRec(domConfig) ? str(domConfig[field]) : undefined;
    // An empty value revives as no function (sval-interpreter.ts:60-62).
    if (!source?.trim()) continue;
    out.push({
      id: `5x:domConfig:${field}`,
      version: "5.x",
      kind: "domConfig",
      owner: "The application's DOM settings",
      field,
      file: "app-data.json",
      source,
      wrapper: "expression-5x",
      sync: true,
    });
  }
  return out;
}

/**
 * 4.x: Sval (ES2018) in Extension mode; when the player is injected with
 * its isolation bundle, the page's own `Function` for rule and element
 * scripts before SVAL_FROM (`rule-engine.service.ts:238-246`,
 * `element-helpers.ts:38-57`) and the player's Sval with the page's window
 * from then on; and the player's Sval in the page without the bundle
 * (`newFunction`, deserialize.helpers.ts:45-52). Step
 * scripts always go through Sval with `letzNavApi`, so in Extension mode
 * they are isolated too. segment-js runs as
 * `new Function` in the page in Extension mode (`window.var.js:15-53`) and
 * in Sval in the Apty frame when injected (`segments.helpers.ts:41-63`),
 * which is given the page's window and document from WINDOW_VARIABLES_FROM
 * (rc-4.29.11:player3.0/src/shared/helpers/segments.helpers.ts:47-55).
 */
function inventory4x(
  files: readonly InventoryFile[],
  mode: "extension" | "injected" | undefined,
  stepWorld: StepWorld4x,
  sval: Change4x,
  segmentWindow: Change4x,
): ScriptEntry[] {
  const out: ScriptEntry[] = [];
  const svalPage = mode === "injected" && stepWorld === "page";
  const bundled = mode === "injected" && !svalPage;
  const engine = bundled && sval !== "after" ? "native-function" : "sval-4x";
  const inPage = svalPage ? { svalPage: true } : {};
  const inEngine = !bundled
    ? inPage
    : sval === "unknown"
      ? { engineUnknown: true }
      : sval === "after" && stepWorld === "apty-frame"
        ? { windowGiven: true }
        : {};
  // SCR-06/4x: Sval runs in the content script, so the page's own globals
  // are not there (letznav-api.helpers.ts:71-76, deserialize.helpers.ts:4-17).
  const isolated = mode === "extension" ? { isolated: true } : {};
  // Step and application scripts always go through Sval with `letzNavApi`
  // (letznav-api.helpers.ts:71-83): in the content script in Extension mode,
  // and injected with the isolation bundle in the player's own frame, whose
  // Sval scope is that frame's window (deserialize.helpers.ts:10-17,
  // isolation.helpers.ts:137). Rule, element and activity scripts there get
  // the page's window instead (element-helpers.ts:43-49).
  const withApi =
    mode !== "injected"
      ? isolated
      : stepWorld === "apty-frame"
        ? { isolated: true, aptyFrame: true }
        : stepWorld === "unknown"
          ? { worldUnknown: true }
          : inPage;
  const rules = files.find((f) => f.name === "rules.json");
  for (const rule of recs(rules?.json)) {
    const name = str(rule.name) ?? String(rule.id ?? "?");
    const pool = isRec(rule.ruleContextPool)
      ? rule.ruleContextPool.customScriptPool
      : undefined;
    if (!isRec(pool)) continue;
    for (const [key, entry] of Object.entries(pool)) {
      const source = isRec(entry) ? str(entry.script) : undefined;
      if (source === undefined) continue;
      out.push({
        id: `4x:rule:${String(rule.id ?? name)}:${key}`,
        version: "4.x",
        kind: "rule",
        owner: `Rule "${name}"`,
        field: `custom script ${key}`,
        file: "rules.json",
        source,
        wrapper: engine,
        sync: true,
        result: "boolean",
        ...isolated,
        ...inEngine,
      });
    }
  }
  for (const file of files) {
    if (!/^flow-[\w-]+\.json$/.test(file.name)) continue;
    const flowSteps = recs(file.json).filter((s) => !s.isDecisionPoint).length;
    recs(file.json).forEach((step, index) => {
      const n = index + 1;
      if (
        Number(step.elementIdentificationType) === 2 &&
        typeof step.customScript === "string"
      ) {
        out.push({
          id: `4x:element:${file.name}:${n}`,
          version: "4.x",
          kind: "element",
          owner: `Step ${n} of ${file.name}`,
          field: "element custom script",
          file: file.name,
          source: step.customScript,
          wrapper: engine,
          sync: true,
          result: "element",
          ...isolated,
          ...inEngine,
        });
      }
      if (typeof step.script === "string" && step.script.trim() !== "") {
        out.push({
          id: `4x:step:${file.name}:${n}`,
          version: "4.x",
          kind: "step",
          owner: `Step ${n} of ${file.name}`,
          field: "step script",
          file: file.name,
          source: step.script,
          wrapper: "step-4x",
          sync: true,
          flowSteps,
          ...withApi,
        });
      }
    });
  }
  for (const { file, item, n, owner } of toolItems(files)) {
    const base = { version: "4.x" as const, owner, file, sync: true };
    if (
      Number(item.elementIdentificationType) === 2 &&
      typeof item.customScript === "string"
    ) {
      out.push({
        ...base,
        id: `4x:element:${file}:${n}`,
        kind: "element",
        field: "element custom script",
        source: item.customScript,
        wrapper: engine,
        result: "element",
        ...isolated,
        ...inEngine,
      });
    }
    recs(item.validators).forEach((validator, at) => {
      if (Number(validator.type) !== 3 || typeof validator.code !== "string") {
        return;
      }
      out.push({
        ...base,
        id: `4x:validator:${file}:${n}:${at}`,
        kind: "validator",
        field: `custom validator ${at + 1}`,
        source: validator.code,
        wrapper: "validator-4x",
        result: "boolean",
        ...isolated,
      });
    });
  }
  // activities.json augmentation scripts run like rule scripts (activities.helper.ts:137-157).
  const activities = files.find((f) => f.name === "activities.json");
  for (const activity of recs(activities?.json)) {
    recs(activity.augmentationScript).forEach((entry, at) => {
      if (typeof entry.customJS !== "string") return;
      out.push({
        id: `4x:activity:${String(activity.id ?? "?")}:${at}`,
        version: "4.x",
        kind: "activity",
        owner: `Activity ${String(activity.id ?? "?")}`,
        field: `augmentation script ${at + 1}`,
        file: "activities.json",
        source: entry.customJS,
        wrapper: engine,
        sync: true,
        ...isolated,
        ...inEngine,
      });
    });
  }
  const segment = files.find((f) => f.name === "segment-js.js");
  if (segment?.text !== undefined) {
    out.push({
      id: "4x:segment",
      version: "4.x",
      kind: "segment",
      owner: "segment-js.js",
      field: "segment script",
      file: "segment-js.js",
      source: segment.text,
      wrapper: mode === "injected" ? "sval-4x" : "native-function",
      sync: true,
      result: "object",
      sentToPlayer: mode !== "injected",
      notFoundBlanked: mode !== "injected",
      ...(!bundled || stepWorld !== "apty-frame" || segmentWindow === "unknown"
        ? {}
        : segmentWindow === "after"
          ? { windowGiven: true }
          : { isolated: true, aptyFrame: true }),
    });
  }
  // custom-js.js: the application's own script, run once in each frame
  // through Sval in every release (script-execution.service.ts:14-21,
  // letznav-api.helpers.ts:71-83), with sendUserAction alone (:12-31).
  const app = files.find((f) => f.name === "custom-js.js");
  if (app?.text !== undefined) {
    out.push({
      id: "4x:app",
      version: "4.x",
      kind: "app",
      owner: "custom-js.js",
      field: "application script",
      file: "custom-js.js",
      source: app.text,
      wrapper: "step-4x",
      sync: true,
      notFoundBlanked: mode !== "injected",
      ...withApi,
    });
  }
  return out;
}

/** Where a 4.x injected player runs step scripts: the page, its own isolation frame, or not known. */
export type StepWorld4x = "page" | "apty-frame" | "unknown";

/** Every script of the kinds above in the case's files. */
export function inventory(
  version: AptyVersion,
  files: readonly InventoryFile[],
  mode?: "extension" | "injected",
  stepWorld4x: StepWorld4x = "unknown",
  release?: string,
): ScriptEntry[] {
  return version === "5.x"
    ? inventory5x(files, mode, changedIn5x(release, RULE_FAILS_ALONE_FROM))
    : inventory4x(
        files,
        mode,
        stepWorld4x,
        changedIn4x(release, SVAL_FROM),
        changedIn4x(release, WINDOW_VARIABLES_FROM),
      );
}
