/**
 * Puts every id value, class token and other attribute value of a page in
 * exactly one bucket, first match wins (DOM Readiness design, section
 * 5.1): noise, covered by Apty's defaults, element-observed change,
 * set-observed change, verified stable, predicted dynamic, pattern,
 * record-specific, state-driven, layout-only, PII-bearing, stable.
 * Evidence outranks shape: a value seen unchanged in the runs is kept
 * whatever it looks like, and a shape only predicts. The state, layout
 * and PII buckets are heuristics and are labeled as such. `looksDynamic`
 * is deliberately not used (docs/development/dom-config.md).
 */
import {
  classifyUnstableClass,
  DEFAULT_IGNORE,
  type DynamicShapeTag,
  type ElementRecord,
  isUnstableAttributeName,
  matchDynamicShape,
} from "@apty/dom-snapshot";
import { isIndependentRun, type RunType } from "../dom-evidence/run-types.js";
import { type PageDiff, valuesByName } from "./diff-runs.js";
import type { FlatRun } from "./flatten.js";
import {
  attributeNameNoise,
  attributeValueNoise,
  classNoise,
  type NoiseHit,
  type NoisePolicy,
} from "./noise.js";
import {
  hasDigitSlot,
  isUrlLike,
  type PiiShape,
  piiShapeOf,
  queryParams,
  skeletonOf,
  sortedUnique,
  withoutQuery,
  withoutUrlPorts,
} from "./text.js";
import type { DefaultIgnoreRule, RunLabel } from "./types.js";
import { RAW_LENS, type ValueLens, type ValueTraits } from "./value-lens.js";

export type Bucket =
  | "noise"
  | "covered-by-defaults"
  | "element-observed-change"
  | "set-observed-change"
  | "verified-stable"
  | "predicted-dynamic"
  | "pattern"
  | "record-specific"
  | "state-driven"
  | "layout-only"
  | "pii"
  | "stable";

export type ItemKind = "id" | "class" | "attribute";

export type RecordKind = "guid" | "timestamp" | "digits" | "hex";

export interface ClassifiedItem {
  kind: ItemKind;
  /** `id`, `class`, or the attribute name. */
  name: string;
  value: string;
  bucket: Bucket;
  /** Highest count in one run of the page. */
  count: number;
  /** Present in every complete run of the intended state, and there were at least two. */
  verified: boolean;
  pii: PiiShape | null;
  noise: NoiseHit | null;
  defaultRule: DefaultIgnoreRule | null;
  recordKind: RecordKind | null;
  /** For a changed URL-shaped value: the query parameters whose value differed between runs of the same link. */
  changedParams: string[];
  /** The pattern is in the attribute's name (`_ngcontent-ng-c123`), not its value. */
  namePattern: boolean;
  /** Verified stable, though shaped like a pattern (`step1`, `col-md-6`): kept, never pattern. */
  patternShape: boolean;
  /** Shaped like a framework counter (`ember123`, `j_idt5`): verified only by a new session or a next build. */
  frameworkCounter: boolean;
  /** A verified framework counter: the runs it was the same in, all of one session and build. */
  verifiedRuns: RunLabel[];
  /** The shape-library entry the value (or, for `class`, the token) matches, when any. */
  dynamicShape: { id: string; tag: DynamicShapeTag } | null;
}

export function isObservedChange(bucket: Bucket): boolean {
  return (
    bucket === "element-observed-change" || bucket === "set-observed-change"
  );
}

export interface ClassifiedPage {
  pageId: string;
  label: string;
  items: ClassifiedItem[];
  /** At least two runs could be compared. */
  compared: boolean;
  elementConfirmed: ReadonlySet<string>;
  /** Whole class values seen in any run. */
  classValues: string[];
  /** The run types of the eligible runs. */
  runTypes: RunType[];
}

/** One page with everything the engine derived from its runs. */
export interface AnalyzedPage {
  pageId: string;
  label: string;
  runs: FlatRun[];
  diff: PageDiff;
  classified: ClassifiedPage;
}

const LABEL_RUN_TYPE: Record<RunLabel, RunType> = {
  initial: "initial",
  "after-reload": "fresh-document",
  repeat: "repeat",
};

/** The run type a run earned: set by whoever proved it, else read from its label. */
export function runTypeOf(meta: {
  label: RunLabel;
  runType?: RunType;
}): RunType {
  return meta.runType ?? LABEL_RUN_TYPE[meta.label];
}

/** Run types that can show a per-render or per-session counter changing (MASTER-DR1, section 7, bucket 5). */
const COUNTER_PROOF_RUN_TYPES: ReadonlySet<RunType> = new Set([
  "new-session",
  "next-build",
]);

export interface ElementEvidenceRun {
  runType: RunType;
  records: readonly ElementRecord[];
}

function recordValues(record: ElementRecord): Map<string, Set<string>> {
  const byName = new Map<string, Set<string>>();
  for (const { name, value } of record.attributes) {
    const tokens =
      name === "class" ? value.split(/\s+/).filter(Boolean) : [value];
    const set = byName.get(name) ?? new Set<string>();
    for (const token of tokens) set.add(token);
    byName.set(name, set);
  }
  return byName;
}

/**
 * Values the same correlated element (key and group ordinal) carried in
 * one run and not in another, where at least one of the two runs is
 * independent: per attribute name (`class` per token), the values on
 * either side of the change.
 */
export function elementObservedChanges(
  runs: readonly ElementEvidenceRun[],
): Map<string, Set<string>> {
  const changed = new Map<string, Set<string>>();
  const indexed = runs.map((run) => ({
    runType: run.runType,
    byKey: new Map(
      run.records.map((record) => [
        `${record.key}\u0000${record.group.ordinal}`,
        recordValues(record),
      ]),
    ),
  }));
  for (let i = 0; i < indexed.length; i++) {
    for (let j = i + 1; j < indexed.length; j++) {
      const a = indexed[i]!;
      const b = indexed[j]!;
      if (a.runType === "repeat" || b.runType === "repeat") continue;
      if (!isIndependentRun(a.runType) && !isIndependentRun(b.runType)) {
        continue;
      }
      for (const [key, aValues] of a.byKey) {
        const bValues = b.byKey.get(key);
        if (!bValues) continue;
        for (const name of new Set([...aValues.keys(), ...bValues.keys()])) {
          const left = aValues.get(name);
          const right = bValues.get(name);
          if (!left || !right) continue;
          const differing = [
            ...[...left].filter((v) => !right.has(v)),
            ...[...right].filter((v) => !left.has(v)),
          ];
          if (differing.length === 0) continue;
          const set = changed.get(name) ?? new Set<string>();
          for (const value of differing) set.add(value);
          changed.set(name, set);
        }
      }
    }
  }
  return changed;
}

export interface ClassifyContext {
  /** Element-level evidence: values a correlated element changed between runs (`elementObservedChanges`). */
  elementChanges?: ReadonlyMap<string, ReadonlySet<string>>;
}

const LAYOUT_ATTRIBUTES = new Set([
  "width",
  "height",
  "align",
  "valign",
  "border",
  "cellpadding",
  "bgcolor",
  "colspan",
  "rowspan",
  "nowrap",
]);

/**
 * Interaction state, ARIA's state attributes included. `aria-label`,
 * `aria-labelledby` and `aria-describedby` name an element and are
 * identity candidates, subject to the locale rule in the priority.
 */
const STATE_ATTRIBUTES = new Set([
  "tabindex",
  "disabled",
  "selected",
  "style",
  "aria-expanded",
  "aria-selected",
  "aria-pressed",
  "aria-checked",
  "aria-current",
  "aria-disabled",
  "aria-busy",
  "aria-hidden",
]);

export function isStateAttribute(name: string): boolean {
  return STATE_ATTRIBUTES.has(name);
}

export function isLayoutAttribute(name: string): boolean {
  return LAYOUT_ATTRIBUTES.has(name);
}

const STATE_CLASS_WORDS = new Set(["even", "odd", "active", "open", "hidden"]);
/** ASSUMPTION: the brief's `ui-*` state classes read as jQuery UI's `ui-state-*`; structural `ui-widget` or `ui-dialog` stay identity. */
const JQUERY_UI_STATE_CLASS = /^ui-state-/;
/** ASSUMPTION (general knowledge of ag-Grid's markup, not measured): its per-row and per-cell state classes. */
const AG_GRID_STATE_CLASS =
  /^ag-(?:row|cell|column|header-cell)-(?:even|odd|first|last|focus|hover|selected|level-\d+|position-absolute|not-inline-editing|inline-editing|range-selected|value-changed)$/;

export function isStateClass(token: string): boolean {
  return (
    STATE_CLASS_WORDS.has(token.toLowerCase()) ||
    JQUERY_UI_STATE_CLASS.test(token) ||
    AG_GRID_STATE_CLASS.test(token) ||
    classifyUnstableClass(token) === "state"
  );
}

/** A per-render or per-session counter from the shared shape library (`value-dynamics.ts`). @internal */
export function isFrameworkCounter(value: string): boolean {
  return matchDynamicShape("", value)?.tag === "counter";
}

const GUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const ISO_TIMESTAMP = /\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/;
const LONG_DIGITS = /\d{5,}/;
const HEX_ID = /(?<![0-9a-z])[0-9a-f]{16,}(?![0-9a-z])/i;

/** @internal */
export function recordKindOf(value: string): RecordKind | null {
  if (GUID.test(value)) return "guid";
  if (ISO_TIMESTAMP.test(value)) return "timestamp";
  if (LONG_DIGITS.test(withoutUrlPorts(value))) return "digits";
  if (HEX_ID.test(value)) return "hex";
  return null;
}

/** What the buckets read from a value; computed again from a token's stored facts it gives the same answer. */
export function valueTraits(value: string): ValueTraits {
  return {
    pii: piiShapeOf(withoutUrlPorts(value)),
    record: recordKindOf(value),
    urlShaped: isUrlLike("", value),
    frameworkCounter: isFrameworkCounter(value),
    stateClass: isStateClass(value),
    defaultClass: DEFAULT_IGNORE.class(value),
  };
}

function kindOf(name: string): ItemKind {
  return name === "id" ? "id" : name === "class" ? "class" : "attribute";
}

function defaultRuleOf(
  name: string,
  value: string,
  traits: ValueTraits,
): DefaultIgnoreRule | null {
  if (name === "class") return traits.defaultClass ? "class-tether" : null;
  if (!DEFAULT_IGNORE.attribute(name, value)) return null;
  return DEFAULT_IGNORE.attribute(name) ? "attribute-name" : "id-for-digits";
}

function noiseOf(
  name: string,
  value: string,
  policy: NoisePolicy,
): NoiseHit | null {
  return (
    attributeNameNoise(name, policy) ??
    (name === "class"
      ? classNoise(value, policy)
      : attributeValueNoise(name, value, policy))
  );
}

/** Per URL-shaped value of one name: the parameters whose value differs between runs for the same link. */
function changingParams(
  values: Iterable<string>,
  lens: ValueLens,
): Map<string, string[]> {
  const byLink = new Map<string, Map<string, Set<string>>>();
  const linkOf = (path: string, params: Array<[string, string]>) =>
    `${path}?${sortedUnique(params.map(([name]) => name)).join("&")}`;
  const parsed: Array<[string, string, Array<[string, string]>]> = [];
  for (const value of values) {
    const stored = lens.entry(value);
    const params = stored ? (stored.query?.params ?? []) : queryParams(value);
    const path = stored ? (stored.query?.link ?? "") : withoutQuery(value);
    if (params.length === 0) continue;
    const link = linkOf(path, params);
    parsed.push([value, link, params]);
    let byParam = byLink.get(link);
    if (!byParam) {
      byParam = new Map();
      byLink.set(link, byParam);
    }
    for (const [param, paramValue] of params) {
      const seen = byParam.get(param) ?? new Set<string>();
      seen.add(paramValue);
      byParam.set(param, seen);
    }
  }
  const result = new Map<string, string[]>();
  for (const [value, link, params] of parsed) {
    const byParam = byLink.get(link)!;
    const changing = sortedUnique(
      params
        .map(([param]) => param)
        .filter((param) => (byParam.get(param)?.size ?? 0) > 1),
    );
    if (changing.length) result.set(value, changing);
  }
  return result;
}

/**
 * Attribute names that differ only in their digits: two or more on the
 * page, or one `isUnstableAttributeName` already knows carries a per-build
 * number (Angular's `_ngcontent-ng-c<n>`). A name without digits, such as
 * `ng-version`, is classified by its values like any other.
 */
function patternNames(names: readonly string[]): Set<string> {
  const groups = new Map<string, string[]>();
  for (const name of names) {
    if (name === "id" || name === "class") continue;
    const skeleton = skeletonOf(name);
    if (!hasDigitSlot(skeleton)) continue;
    groups.set(skeleton, [...(groups.get(skeleton) ?? []), name]);
  }
  return new Set(
    [...groups.values()].flatMap((group) =>
      group.length >= 2 ? group : group.filter(isUnstableAttributeName),
    ),
  );
}

function dynamicShapeOf(
  name: string,
  value: string,
  traits: ValueTraits,
): ClassifiedItem["dynamicShape"] {
  const shape = matchDynamicShape(name, value);
  if (shape?.target === "value") return { id: shape.id, tag: shape.tag };
  return traits.frameworkCounter
    ? { id: "framework-counter", tag: "counter" }
    : null;
}

export function classifyPage(
  pageId: string,
  label: string,
  runs: FlatRun[],
  diff: PageDiff,
  policy: NoisePolicy,
  lens: ValueLens = RAW_LENS,
  context: ClassifyContext = {},
): ClassifiedPage {
  const maps = runs.map(valuesByName);
  const eligibleMaps = diff.eligible.map((index) => maps[index]!);
  const compared = eligibleMaps.length >= 2;
  const eligibleLabels = diff.eligible.map((index) => runs[index]!.meta.label);
  const eligibleRunTypes = diff.eligible.map((index) =>
    runTypeOf(runs[index]!.meta),
  );
  const counterProven = eligibleRunTypes.some((type) =>
    COUNTER_PROOF_RUN_TYPES.has(type),
  );
  const items: ClassifiedItem[] = [];
  const names = sortedUnique(maps.flatMap((map) => [...map.keys()]));
  const nameIsPattern = patternNames(names);

  for (const name of names) {
    const perRun = maps.map((map) => map.get(name));
    const counts = new Map<string, number>();
    for (const values of perRun) {
      for (const [value, count] of values ?? []) {
        counts.set(value, Math.max(counts.get(value) ?? 0, count));
      }
    }
    const kind = kindOf(name);
    const changed = diff.changed.get(name) ?? new Set<string>();
    const elementChanged = context.elementChanges?.get(name);
    const nameElementConfirmed = diff.elementConfirmed.has(name);
    const eligibleValues = eligibleMaps.map((map) => map.get(name));
    const params =
      changed.size || elementChanged?.size
        ? changingParams(
            new Set(
              eligibleValues.flatMap((values) => [...(values?.keys() ?? [])]),
            ),
            lens,
          )
        : new Map<string, string[]>();

    const pending: ClassifiedItem[] = [];
    const skeletons = new Map<string, number>();
    const traitsOf = new Map<string, ValueTraits>();
    const skeletonKeyOf = (value: string) => {
      const stored = lens.entry(value);
      return stored?.skeleton ?? skeletonOf(stored?.standIn ?? value);
    };
    for (const value of sortedUnique(counts.keys())) {
      const traits = lens.entry(value)?.traits ?? valueTraits(value);
      traitsOf.set(value, traits);
      const noise = noiseOf(name, value, policy);
      const defaultRule = noise
        ? null
        : defaultRuleOf(name, lens.standIn(value), traits);
      const item: ClassifiedItem = {
        kind,
        name,
        value,
        bucket: noise
          ? "noise"
          : defaultRule
            ? "covered-by-defaults"
            : "stable",
        count: counts.get(value)!,
        verified:
          compared && eligibleValues.every((values) => values?.has(value)),
        pii: traits.pii,
        noise,
        defaultRule,
        recordKind: null,
        changedParams: [],
        namePattern: false,
        patternShape: false,
        frameworkCounter: false,
        verifiedRuns: [],
        dynamicShape: dynamicShapeOf(name, lens.standIn(value), traits),
      };
      if (item.bucket === "stable") {
        const skeleton = skeletonKeyOf(value);
        if (hasDigitSlot(skeleton)) {
          skeletons.set(skeleton, (skeletons.get(skeleton) ?? 0) + 1);
        }
        pending.push(item);
      }
      items.push(item);
    }

    for (const item of pending) {
      const { value } = item;
      const traits = traitsOf.get(value)!;
      const skeletonCount = skeletons.get(skeletonKeyOf(value)) ?? 0;
      const counter = item.dynamicShape?.tag === "counter";
      item.frameworkCounter = counter;
      if (counter && item.verified) item.verifiedRuns = eligibleLabels;
      // Privacy before persistence: a PII-shaped value seen unchanged is never kept as an anchor.
      const verifiedStable =
        item.verified && (!counter || counterProven) && item.pii === null;
      if (
        elementChanged?.has(value) ||
        (changed.has(value) && nameElementConfirmed)
      ) {
        item.bucket = "element-observed-change";
        item.changedParams = params.get(value) ?? [];
      } else if (changed.has(value)) {
        item.bucket = "set-observed-change";
        item.changedParams = params.get(value) ?? [];
      } else if (nameIsPattern.has(name)) {
        // The generated part is in the name; a value seen unchanged says nothing about it.
        item.bucket = "pattern";
        item.namePattern = true;
      } else if (verifiedStable) {
        item.bucket = "verified-stable";
        item.patternShape = skeletonCount >= 2 || item.dynamicShape !== null;
      } else if (item.dynamicShape) {
        item.bucket = "predicted-dynamic";
      } else if (skeletonCount >= 2) {
        item.bucket = "pattern";
      } else if (traits.record) {
        item.bucket = "record-specific";
        item.recordKind = traits.record;
      } else if (
        kind === "class" ? traits.stateClass : isStateAttribute(name)
      ) {
        item.bucket = "state-driven";
      } else if (kind === "attribute" && isLayoutAttribute(name)) {
        item.bucket = "layout-only";
      } else if (item.pii) {
        item.bucket = "pii";
      }
    }
  }
  return {
    pageId,
    label,
    items,
    compared,
    elementConfirmed: diff.elementConfirmed,
    classValues: sortedUnique(
      runs.flatMap((run) => [...run.classValues.keys()]),
    ),
    runTypes: sortedUnique(eligibleRunTypes) as RunType[],
  };
}
