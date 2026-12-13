/**
 * DOM Readiness (DR1) in one frame: the capture, replay and facts the
 * frame responder answers with (`dom-verify-capture`, `dom-verify-replay`,
 * `dom-readiness-frame-facts`). Records never leave the frame: only keys
 * (already salted hashes), ordinals, booleans, salted hashes of identifier
 * values and the selections 5.x would store, which the service worker must
 * hold across a reload to replay.
 */
import { compileDomConfig } from "./apty-engine/config-compiler.js";
import {
  type DomConfigSchema,
  domConfigSchema,
  type PartialSelectorCondition,
  type RuleNode,
} from "./apty-engine/dom-config-schema.js";
import { walkComposedTree } from "./composed-tree.js";
import {
  type ClickListenerProbe,
  type ElementImportance,
  type ElementRecord,
  hashWithSalt,
  isInteractiveElement,
} from "./element-evidence.js";
import {
  collectElementRecordsWithElements,
  type LiveElementRecord,
  type LiveElementRecordsResult,
} from "./element-evidence-live.js";
import { hitTestElement } from "./health-hit-testing.js";
import { ignoredRootPolicy } from "./ignored-roots.js";
import {
  type NavigationFacts,
  readNavigationFacts,
} from "./navigation-facts.js";
import {
  type CapturedElementSelections,
  captureSelections,
  type ReplayedElementSelections,
  replaySelections,
  ruleCanAffect,
  type VerifyConfig,
} from "./verify-in-frame.js";

export const READINESS_FRAME_LIMITS = {
  maxElements: 2000,
  maxConfigs: 4,
  maxHitTests: 200,
  maxCanvases: 10,
  maxCspChars: 8192,
} as const;

/** One config to capture under. `overrides`, when given, lets the frame skip elements the config cannot change (`ruleCanAffect`). */
export interface ReadinessFrameConfig {
  id: string;
  schema: DomConfigSchema;
  overrides?: DomConfigSchema;
}

/** What one record may tell the service worker: no attribute, text or path. */
export interface ReadinessElementFacts {
  key: string;
  ordinal: number;
  importance: ElementImportance;
  visible: boolean;
  /** The accessible name is neither empty, generic nor digits only (decided on the raw name, in the frame). */
  qualityName: boolean;
  shadow: "none" | "open";
  inert: boolean;
  ariaHiddenClickable: boolean;
  /** `attribute:valueHash` of a test attribute; empty when none. */
  testAttribute: string;
  /** Salted hash of the (already minimised) `id` value; null when none. */
  idHash: string | null;
  nameHash: string | null;
}

export interface ReadinessCaptureOptions {
  salt: string;
  frameKey: string;
  ignoredRoots?: readonly string[];
  maxElements?: number;
  clickListenerProbe?: ClickListenerProbe;
}

export interface ReadinessCaptureCounters {
  elementsWalked: number;
  selectorComputations: number;
  /** (element, config) selections computed; a config `ruleCanAffect` skipped is not counted. */
  configsChecked: number;
}

export interface ReadinessCaptureResult {
  frameKey: string;
  records: { count: number; partial: boolean };
  elements: ReadinessElementFacts[];
  selections: CapturedElementSelections[];
  /** Each selection played back on the document it was captured on: the playback facts D2 reads. */
  selfReplays: ReplayedElementSelections[];
  partial: boolean;
  counters: ReadinessCaptureCounters;
  closedShadowSuspects: number;
  /** Interactive elements inside closed shadow roots, where the content script can open them (`chrome.dom`). */
  closedShadowTargets: number;
  compileIssues: Record<string, string[]>;
  navigationFacts: NavigationFacts;
}

export interface ReadinessReplayResult {
  frameKey: string;
  replays: ReplayedElementSelections[];
  elements: ReadinessElementFacts[];
  partial: boolean;
  plays: number;
  navigationFacts: NavigationFacts;
}

export interface CanvasFacts {
  /** Share (0–1) of the viewport the canvas covers. */
  viewportShare: number;
  hasPointerListener: boolean;
  /** A rendered interactive element overlaps the canvas. */
  domControlsOver: boolean;
}

export interface HitTestFacts {
  key: string;
  ordinal: number;
  points: number;
  reached: number;
}

export interface ReadinessFrameFactsOptions {
  salt: string;
  frameKey: string;
  ignoredRoots?: readonly string[];
  maxHitTests?: number;
  clickListenerProbe?: ClickListenerProbe;
}

export interface ReadinessFrameFacts {
  navigationFacts: NavigationFacts;
  /** The `<meta http-equiv="Content-Security-Policy">` policy, when the document has one. */
  cspMeta: string | null;
  canvases: CanvasFacts[];
  hitTests: HitTestFacts[];
  /** More visible records than `maxHitTests`. */
  hitTestsPartial: boolean;
}

const HIT_TEST_POINTS = 9;

const RULE_FIELDS = [
  "ignoreDomChangeConditions",
  "ignoreElementSelectionConditions",
] as const;
const STRING_LIST_FIELDS = [
  "attributePriority",
  "partialSelectorAttributes",
  "scopeRootSelectors",
] as const;
const NULLABLE_STRING_FIELDS = [
  "partialSelectorsFunction",
  "screenTokenFunction",
  "ignoreSelectorIdFunction",
  "ignoreSelectorClassFunction",
] as const;
const NULLABLE_NUMBER_FIELDS = ["domDebounceTime", "maxZIndex"] as const;

function stringList(value: unknown): string[] | undefined {
  return Array.isArray(value) && value.every((v) => typeof v === "string")
    ? [...value]
    : undefined;
}

function isRuleNode(value: unknown): value is RuleNode {
  if (!value || typeof value !== "object") return false;
  const node = value as { type?: unknown; children?: unknown };
  if (node.type === "condition") return true;
  return node.type === "group" && Array.isArray(node.children);
}

function isPartialRow(value: unknown): value is PartialSelectorCondition {
  const row = value as Partial<PartialSelectorCondition> | null;
  return (
    !!row &&
    typeof row.key === "string" &&
    Array.isArray(row.value) &&
    row.value.every((v) => typeof v === "string")
  );
}

/** A 5.x `DOMConfigSchema` from a message: known fields of the right type, the schema's defaults for the rest; null for a non-object. */
export function toDomConfigSchema(value: unknown): DomConfigSchema | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const fields: Partial<DomConfigSchema> = {};
  for (const field of STRING_LIST_FIELDS) {
    const list = stringList(input[field]);
    if (list) fields[field] = list;
  }
  for (const field of RULE_FIELDS) {
    if (input[field] === null || isRuleNode(input[field])) {
      fields[field] = input[field] as RuleNode | null;
    }
  }
  for (const field of NULLABLE_STRING_FIELDS) {
    const v = input[field];
    if (v === null || typeof v === "string") fields[field] = v;
  }
  for (const field of NULLABLE_NUMBER_FIELDS) {
    const v = input[field];
    if (v === null || (typeof v === "number" && Number.isFinite(v))) {
      fields[field] = v;
    }
  }
  if (input.enableShadowDOMSupport === null) {
    fields.enableShadowDOMSupport = null;
  } else if (typeof input.enableShadowDOMSupport === "boolean") {
    fields.enableShadowDOMSupport = input.enableShadowDOMSupport;
  }
  if (typeof input.frameSelectorTagOnly === "boolean") {
    fields.frameSelectorTagOnly = input.frameSelectorTagOnly;
  }
  if (
    Array.isArray(input.partialSelectorsConditions) &&
    input.partialSelectorsConditions.every(isPartialRow)
  ) {
    fields.partialSelectorsConditions = input.partialSelectorsConditions;
  }
  return domConfigSchema(fields);
}

/** The configs a message carries, in order, each with a valid id and schema; at most `maxConfigs`. */
export function toReadinessFrameConfigs(
  value: unknown,
  maxConfigs: number = READINESS_FRAME_LIMITS.maxConfigs,
): ReadinessFrameConfig[] {
  if (!Array.isArray(value)) return [];
  const configs: ReadinessFrameConfig[] = [];
  for (const entry of value) {
    if (configs.length >= maxConfigs) break;
    const item = entry as {
      id?: unknown;
      schema?: unknown;
      overrides?: unknown;
    };
    const schema = toDomConfigSchema(item?.schema);
    if (typeof item?.id !== "string" || !item.id || !schema) continue;
    if (configs.some((c) => c.id === item.id)) continue;
    const overrides = toDomConfigSchema(item.overrides);
    configs.push({ id: item.id, schema, ...(overrides ? { overrides } : {}) });
  }
  return configs;
}

function attributeValue(record: ElementRecord, name: string): string | null {
  return record.attributes.find((a) => a.name === name)?.value ?? null;
}

export function elementFacts(
  record: ElementRecord,
  salt: string,
): ReadinessElementFacts {
  const id = attributeValue(record, "id");
  const name = attributeValue(record, "name");
  return {
    key: record.key,
    ordinal: record.group.ordinal,
    importance: record.importance,
    visible: record.visible,
    qualityName: record.accessibleName.quality === "good",
    shadow: record.reach.shadow,
    inert: record.reach.inert,
    ariaHiddenClickable: record.reach.ariaHiddenClickable,
    testAttribute: record.keyParts.testAttribute,
    idHash: id ? hashWithSalt(salt, `id:${id}`) : null,
    nameHash: name ? hashWithSalt(salt, `name:${name}`) : null,
  };
}

function insideClosedRoot(owner: Document | ShadowRoot): boolean {
  let root: Node = owner;
  while (root instanceof ShadowRoot) {
    if (root.mode === "closed") return true;
    root = root.host.getRootNode();
  }
  return false;
}

/** Interactive elements behind closed shadow roots, counted where the walk can open them. */
export function countClosedShadowTargets(
  root: Document,
  options: { maxWalk?: number; clickListenerProbe?: ClickListenerProbe } = {},
): number {
  let targets = 0;
  walkComposedTree(
    root,
    (element, owner) => {
      if (
        owner instanceof ShadowRoot &&
        insideClosedRoot(owner) &&
        isInteractiveElement(element, options.clickListenerProbe)
      ) {
        targets++;
      }
    },
    { maxElements: options.maxWalk },
  );
  return targets;
}

function collectLive(
  root: Document,
  options: {
    salt: string;
    frameKey: string;
    ignoredRoots?: readonly string[];
    maxElements?: number;
    clickListenerProbe?: ClickListenerProbe;
  },
): LiveElementRecordsResult {
  return collectElementRecordsWithElements(root, {
    salt: options.salt,
    frameKey: options.frameKey,
    ignoredRoots: options.ignoredRoots,
    maxElements: options.maxElements ?? READINESS_FRAME_LIMITS.maxElements,
    clickListenerProbe: options.clickListenerProbe,
  });
}

/**
 * R0 in this frame: record every interactive element, capture the selection
 * each config stores for it, and play each selection back on this same
 * document. `configs[0]` is the Baseline; a later config is captured only
 * where its overrides can change the selection.
 */
export function captureReadinessFrame(
  root: Document,
  configs: readonly ReadinessFrameConfig[],
  options: ReadinessCaptureOptions,
): ReadinessCaptureResult {
  const maxElements = options.maxElements ?? READINESS_FRAME_LIMITS.maxElements;
  const live = collectLive(root, { ...options, maxElements });
  const records = live.live.map(({ record }) => record);
  const compileIssues: Record<string, string[]> = {};
  const verifyConfigs: VerifyConfig[] = configs.map(({ id, schema }) => {
    const compiled = compileDomConfig(schema);
    if (compiled.issues.length) {
      compileIssues[id] = compiled.issues.map((i) => `${i.field}:${i.code}`);
    }
    return { id, config: compiled.desConfig };
  });
  const overridesById = new Map(
    configs.map(({ id, overrides }) => [id, overrides]),
  );
  const baselineSchema = configs[0]?.schema;
  const captured =
    verifyConfigs.length > 0
      ? captureSelections(root, verifyConfigs, records, {
          salt: options.salt,
          frameKey: options.frameKey,
          ignoredRoots: options.ignoredRoots,
          maxElements,
          affects: (configId, _record, element) => {
            const overrides = overridesById.get(configId);
            return overrides
              ? ruleCanAffect(overrides, element, { baseline: baselineSchema })
              : true;
          },
        })
      : { selections: [], partial: false, computations: 0, notFound: 0 };
  const selfReplays = replaySelections(root, captured.selections, {
    salt: options.salt,
    frameKey: options.frameKey,
    ignoredRoots: options.ignoredRoots,
    live,
  }).replays;
  return {
    frameKey: options.frameKey,
    records: { count: records.length, partial: live.partial },
    elements: records.map((record) => elementFacts(record, options.salt)),
    selections: captured.selections,
    selfReplays,
    partial: live.partial || captured.partial,
    counters: {
      elementsWalked: live.walked,
      selectorComputations: captured.computations,
      configsChecked: captured.selections.reduce(
        (sum, s) => sum + Object.keys(s.byConfig).length,
        0,
      ),
    },
    closedShadowSuspects: live.closedShadowSuspects,
    closedShadowTargets: countClosedShadowTargets(root, {
      clickListenerProbe: options.clickListenerProbe,
    }),
    compileIssues,
    navigationFacts: readNavigationFacts(root.defaultView ?? window),
  };
}

/** A later run in this frame: play every stored selection, the presence check first. */
export function replayReadinessFrame(
  root: Document,
  stored: readonly CapturedElementSelections[],
  options: Omit<ReadinessCaptureOptions, "maxElements">,
): ReadinessReplayResult {
  const live = collectLive(root, options);
  const result = replaySelections(root, stored, {
    salt: options.salt,
    frameKey: options.frameKey,
    ignoredRoots: options.ignoredRoots,
    live,
  });
  return {
    frameKey: options.frameKey,
    replays: result.replays,
    elements: live.live.map(({ record }) => elementFacts(record, options.salt)),
    partial: result.partial,
    plays: result.plays,
    navigationFacts: readNavigationFacts(root.defaultView ?? window),
  };
}

function overlapArea(a: DOMRect, b: DOMRect): number {
  const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return width > 0 && height > 0 ? width * height : 0;
}

function viewportRect(view: Window): DOMRect {
  return new DOMRect(0, 0, view.innerWidth, view.innerHeight);
}

function canvasFacts(
  root: Document,
  live: readonly LiveElementRecord[],
  probe: ClickListenerProbe | undefined,
): CanvasFacts[] {
  const view = root.defaultView;
  if (!view) return [];
  const viewport = viewportRect(view);
  const viewportArea = viewport.width * viewport.height;
  const controls = live
    .filter(({ record }) => record.visible)
    .map(({ element }) => element);
  return Array.from(root.querySelectorAll("canvas"))
    .slice(0, READINESS_FRAME_LIMITS.maxCanvases)
    .map((canvas) => {
      const rect = canvas.getBoundingClientRect();
      const share =
        viewportArea > 0 ? overlapArea(rect, viewport) / viewportArea : 0;
      const element = canvas as HTMLCanvasElement;
      return {
        viewportShare: Math.round(share * 1000) / 1000,
        hasPointerListener:
          element.onclick !== null ||
          element.onpointerdown !== null ||
          element.onmousedown !== null ||
          (probe?.(canvas) ?? false),
        domControlsOver: controls.some(
          (control) =>
            control !== canvas &&
            overlapArea(control.getBoundingClientRect(), rect) > 0,
        ),
      };
    });
}

function cspMetaOf(root: Document): string | null {
  for (const meta of Array.from(root.querySelectorAll("meta[http-equiv]"))) {
    if (
      meta.getAttribute("http-equiv")?.toLowerCase() ===
      "content-security-policy"
    ) {
      const content = meta.getAttribute("content");
      if (content) return content.slice(0, READINESS_FRAME_LIMITS.maxCspChars);
    }
  }
  return null;
}

/**
 * The 9-point hit test of each visible record, after scrolling it to the
 * middle of the viewport (bounded by `maxHitTests`). The window's scroll
 * position is put back afterwards; nested scroll containers keep theirs.
 */
function hitTests(
  root: Document,
  live: readonly LiveElementRecord[],
  options: ReadinessFrameFactsOptions,
): { hitTests: HitTestFacts[]; partial: boolean } {
  const view = root.defaultView;
  const max = options.maxHitTests ?? READINESS_FRAME_LIMITS.maxHitTests;
  const visible = live.filter(({ record }) => record.visible);
  const policy = ignoredRootPolicy(options.ignoredRoots);
  const start = view ? { x: view.scrollX, y: view.scrollY } : null;
  const results: HitTestFacts[] = [];
  for (const { record, element } of visible.slice(0, max)) {
    if (typeof element.scrollIntoView === "function") {
      element.scrollIntoView({ block: "center", inline: "nearest" });
    }
    const result = hitTestElement(element, policy);
    if (!result || result.classification === "hidden") continue;
    results.push({
      key: record.key,
      ordinal: record.group.ordinal,
      points: HIT_TEST_POINTS,
      reached: result.pointsPassed,
    });
  }
  if (view && start && (view.scrollX !== start.x || view.scrollY !== start.y)) {
    view.scrollTo(start.x, start.y);
  }
  return { hitTests: results, partial: visible.length > max };
}

/** Facts about this frame that no config changes: freshness, CSP, canvases and hit tests. */
export function readReadinessFrameFacts(
  root: Document,
  options: ReadinessFrameFactsOptions,
): ReadinessFrameFacts {
  const live = collectLive(root, options).live;
  const tested = hitTests(root, live, options);
  return {
    navigationFacts: readNavigationFacts(root.defaultView ?? window),
    cspMeta: cspMetaOf(root),
    canvases: canvasFacts(root, live, options.clickListenerProbe),
    hitTests: tested.hitTests,
    hitTestsPartial: tested.partial,
  };
}
