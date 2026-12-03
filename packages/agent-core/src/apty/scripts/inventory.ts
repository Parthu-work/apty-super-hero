/**
 * The customer scripts in a case's content files, each with what the player
 * does with it (SE flow WP16, item 1): how it wraps it, whether it waits for
 * a sync result, what the result must be, and whether `apty` and the page's
 * own globals are there. Only the kinds the workflow checks need are listed:
 * 5.x rule `customScript`, element `CUSTOM_SCRIPT`, step CTA and DOM_CHANGE
 * application scripts;
 * 4.x rule `customScriptPool`, type-2 element scripts, `step.script` and
 * `segment-js.js`.
 */
import type { AptyVersion } from "../content-source.js";
import type { WrapperId } from "./parse.js";

export type ScriptKind =
  | "rule"
  | "element"
  | "click"
  | "step"
  | "segment"
  | "activity"
  | "augmentation";

export interface ScriptEntry {
  id: string;
  version: AptyVersion;
  kind: ScriptKind;
  /** What the SE recognises: "Rule "Is manager"", "Step 3 of flow-12.json". */
  owner: string;
  field: string;
  file: string;
  source: string;
  wrapper: WrapperId;
  /** The player reads the result at once: a Promise is not awaited. */
  sync: boolean;
  /** What the result must be, if anything. */
  result?: "boolean" | "element" | "object";
  /** The player calls it with no `apty`. */
  aptyAbsent?: boolean;
  /** It runs in the extension's isolated world, where the page's own globals are undefined. */
  isolated?: boolean;
  /** Its result is sent to the player, so it must be a plain object. */
  sentToPlayer?: boolean;
  /** 5.x DOM_CHANGE: only a record result is merged into `window.aptyAugmentation`. */
  mergedAsRecord?: boolean;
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

function inventory5x(files: readonly InventoryFile[]): ScriptEntry[] {
  const out: ScriptEntry[] = [];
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
        isolated: true,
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
        });
      });
    }
  }
  // DOM_CHANGE scripts: awaited, and only a record is merged into the
  // augmentation (player-rule-evaluation.bindings.ts:150-183@3f3adba).
  const scripts = files.find((f) => f.name === "application-script.json");
  for (const script of recs(scripts?.json)) {
    if (
      script.executeOn !== "DOM_CHANGE" ||
      typeof script.scriptContent !== "string"
    ) {
      continue;
    }
    const name = str(script.name) ?? str(script.id) ?? "?";
    out.push({
      id: `5x:augmentation:${str(script.id) ?? name}`,
      version: "5.x",
      kind: "augmentation",
      owner: `Application script "${name}"`,
      field: "DOM_CHANGE script",
      file: "application-script.json",
      source: script.scriptContent,
      wrapper: "async-5x",
      sync: false,
      mergedAsRecord: true,
    });
  }
  return out;
}

/**
 * 4.x: Sval (ES2018) in Extension mode; the page's own `Function` when the
 * player is injected (isolation on), for rule and element scripts
 * (`rule-engine.service.ts:238-246`, `element-helpers.ts:38-57`). Step
 * scripts always go through Sval with `letzNavApi`. segment-js runs as
 * `new Function` in the page in Extension mode (`window.var.js:15-53`) and
 * in Sval in the Apty frame when injected (`segments.helpers.ts:41-63`).
 */
function inventory4x(
  files: readonly InventoryFile[],
  mode: "extension" | "injected" | undefined,
): ScriptEntry[] {
  const out: ScriptEntry[] = [];
  const engine = mode === "injected" ? "native-function" : "sval-4x";
  // SCR-06/4x: Sval runs in the content script, so the page's own globals
  // are not there (letznav-api.helpers.ts:71-76, deserialize.helpers.ts:4-17).
  const isolated = mode === "extension" ? { isolated: true } : {};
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
      });
    }
  }
  for (const file of files) {
    if (!/^flow-[\w-]+\.json$/.test(file.name)) continue;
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
        });
      }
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
    });
  }
  return out;
}

/** Every script of the kinds above in the case's files. */
export function inventory(
  version: AptyVersion,
  files: readonly InventoryFile[],
  mode?: "extension" | "injected",
): ScriptEntry[] {
  return version === "5.x" ? inventory5x(files) : inventory4x(files, mode);
}
