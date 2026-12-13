/**
 * The verify sweep's in-frame half (DOM Readiness design, section 5.3):
 * capture the selection 5.x would store for each recorded element under
 * each candidate config, then, on a later independent run, play every
 * stored selection the 5.x way and judge it against the element that
 * carries the same correlation key.
 */

import {
  compileIgnoreRules,
  compilePartialSelectorRows,
} from "./apty-engine/config-compiler.js";
import type { DomConfigSchema } from "./apty-engine/dom-config-schema.js";
import {
  type AptyPlayback,
  type CapturedSelector,
  captureSelector,
  playSelection,
} from "./apty-selector.js";
import { composedParentElement } from "./composed-tree.js";
import type { ElementPattern } from "./des-engine.js";
import { resetDesPerformanceCaches } from "./des-engine.js";
import {
  type CorrelationKey,
  ELEMENT_EVIDENCE_LIMITS,
  type ElementRecord,
  isPresent,
  presenceIndex,
} from "./element-evidence.js";
import {
  collectElementRecordsWithElements,
  type LiveElementRecordsResult,
  liveElementIndex,
} from "./element-evidence-live.js";
import { shadowHostChain } from "./element-ref.js";
import type { DesConfig } from "./health-attribute-classification.js";

/** Mirrors `ReplayVerdict` in `@apty/browser-runtime`'s DOM Readiness types. */
export type VerifyVerdict =
  | "DIRECT_STABLE"
  | "RECOVERED_STABLE"
  | "POSITIONAL_STABLE"
  | "AMBIGUOUS"
  | "WRONG_TARGET"
  | "NOT_RESOLVED"
  | "HOST_NOT_RESOLVED"
  | "ABSENT";

export type VerifyPartialKind = "^=" | "$=" | "*=";

/** The structural part of `SelectorShape`; the playback part comes from the replay. */
export interface VerifySelectionShape {
  levels: number;
  leafConditions: number;
  identityAttributeCount: number;
  allLevelsAttributeAnchored: boolean;
  /** The weakest partial operator anywhere in the selector. */
  partial: VerifyPartialKind | null;
  hasHas: boolean;
  hasNth: boolean;
  tagOnly: boolean;
}

export interface VerifySelection {
  selector: string;
  /** Set by the caller that knows how the frame is reached. */
  frameSelector?: string;
  /** One selector per shadow host, outermost first; absent in the document's own tree. */
  hostChain?: string[];
  shape: VerifySelectionShape;
}

export interface VerifyConfig {
  id: string;
  config: DesConfig;
}

export interface CapturedElementSelections {
  key: CorrelationKey;
  /** The record's group ordinal: a tie-break between elements that share the key. */
  ordinal: number;
  /** A config the `affects` test skipped is absent: it selects as `configs[0]` does. */
  byConfig: Record<string, VerifySelection>;
}

export interface CaptureSelectionsOptions {
  /** The salt the records were keyed with. */
  salt: string;
  /** Default: the first record's frame key. */
  frameKey?: string;
  ignoredRoots?: readonly string[];
  maxElements?: number;
  maxConfigs?: number;
  /** Whether a config other than `configs[0]` can change the element's selection; default always. */
  affects?: (
    configId: string,
    record: ElementRecord,
    element: Element,
  ) => boolean;
}

export interface CaptureSelectionsResult {
  selections: CapturedElementSelections[];
  /** A budget left records or configs out, or the live walk was cut short. */
  partial: boolean;
  /** `captureSelector` runs, host selectors included: a deterministic cost measure. */
  computations: number;
  /** Records whose key and ordinal are not on the live page. */
  notFound: number;
}

export const VERIFY_LIMITS = {
  maxElements: 4000,
  maxConfigs: 64,
} as const;

const IDENTITY_ATTRIBUTES = [
  "data-testid",
  "data-test",
  "data-qa",
  "data-cy",
  "data-automation-id",
  "id",
  "name",
  "aria-label",
];

const PARTIAL_OPERATORS: Record<string, VerifyPartialKind> = {
  prefix: "^=",
  suffix: "$=",
  partial: "*=",
};

const PARTIAL_STRENGTH: Record<VerifyPartialKind, number> = {
  "^=": 0,
  "$=": 0,
  "*=": 1,
};

function allPatterns(path: readonly ElementPattern[]): ElementPattern[] {
  return path.flatMap((pattern) => [
    pattern,
    ...(pattern.descendants ?? []).flatMap(allPatterns),
  ]);
}

function weakestPartial(
  patterns: readonly ElementPattern[],
): VerifyPartialKind | null {
  let weakest: VerifyPartialKind | null = null;
  for (const pattern of patterns) {
    const types = [
      ...pattern.attributes.map((a) => a.selectionType),
      ...pattern.classes.map((c) => c.selectionType),
    ];
    for (const type of types) {
      const kind = type ? PARTIAL_OPERATORS[type] : undefined;
      if (
        kind &&
        (!weakest || PARTIAL_STRENGTH[kind] > PARTIAL_STRENGTH[weakest])
      ) {
        weakest = kind;
      }
    }
  }
  return weakest;
}

function isAttributeAnchored(pattern: ElementPattern): boolean {
  return (
    pattern.classes.length > 0 ||
    pattern.attributes.some((a) => a.value !== undefined)
  );
}

export function selectionShape(
  captured: CapturedSelector,
  config: DesConfig,
): VerifySelectionShape {
  const { path, facts } = captured;
  const leaf = path[path.length - 1];
  const identity = new Set([
    ...IDENTITY_ATTRIBUTES,
    ...(config.identityAttributes ?? []),
  ]);
  const identityAttributeCount = leaf
    ? leaf.attributes.filter(
        (a) => a.value !== undefined && identity.has(a.name),
      ).length
    : 0;
  return {
    levels: facts.levels,
    leafConditions: facts.leafConditions,
    identityAttributeCount,
    allLevelsAttributeAnchored:
      path.length > 0 && path.every(isAttributeAnchored),
    partial: weakestPartial(allPatterns(path)),
    hasHas: facts.descendant,
    hasNth: facts.positional,
    tagOnly:
      facts.levels === 1 &&
      facts.leafConditions === 0 &&
      !facts.descendant &&
      !facts.positional,
  };
}

function locate(
  index: ReadonlyMap<CorrelationKey, readonly Element[]>,
  key: CorrelationKey,
  ordinal: number,
): Element | null {
  return index.get(key)?.[ordinal] ?? null;
}

/**
 * For each record, the selection under each config. `configs[0]` is the
 * reference (the Baseline) and is always computed; another config only
 * when `affects` allows it. Host selectors are computed once per host
 * and config.
 */
export function captureSelections(
  root: Document,
  configs: readonly VerifyConfig[],
  records: readonly ElementRecord[],
  options: CaptureSelectionsOptions,
): CaptureSelectionsResult {
  resetDesPerformanceCaches();
  const maxElements = options.maxElements ?? VERIFY_LIMITS.maxElements;
  const maxConfigs = options.maxConfigs ?? VERIFY_LIMITS.maxConfigs;
  const affects = options.affects ?? (() => true);
  const live = collectElementRecordsWithElements(root, {
    salt: options.salt,
    frameKey: options.frameKey ?? records[0]?.frameKey ?? "",
    ignoredRoots: options.ignoredRoots,
    maxElements: Math.max(maxElements, ELEMENT_EVIDENCE_LIMITS.maxElements),
  });
  const index = liveElementIndex(live.live);
  const used = configs.slice(0, maxConfigs);
  const targets = records.slice(0, maxElements);
  const hostSelectors = used.map(() => new Map<Element, string>());
  let computations = 0;
  let notFound = 0;

  const selections: CapturedElementSelections[] = [];
  for (const record of targets) {
    const element = locate(index, record.key, record.group.ordinal);
    if (!element) {
      notFound++;
      continue;
    }
    const hosts = shadowHostChain(element);
    const byConfig: Record<string, VerifySelection> = {};
    used.forEach(({ id, config }, i) => {
      if (i > 0 && !affects(id, record, element)) return;
      const captured = captureSelector(element, config);
      computations++;
      const cache = hostSelectors[i]!;
      const hostChain = hosts.map((host) => {
        let selector = cache.get(host);
        if (selector === undefined) {
          selector = captureSelector(host, config).selector;
          computations++;
          cache.set(host, selector);
        }
        return selector;
      });
      byConfig[id] = {
        selector: captured.selector,
        ...(hostChain.length ? { hostChain } : {}),
        shape: selectionShape(captured, config),
      };
    });
    selections.push({
      key: record.key,
      ordinal: record.group.ordinal,
      byConfig,
    });
  }

  return {
    selections,
    partial:
      live.partial ||
      configs.length > used.length ||
      records.length > targets.length,
    computations,
    notFound,
  };
}

/**
 * The verdict for one playback of a selection whose right element is
 * `right` (design, section 4.3):
 *
 * - a broken host chain that did not land on `right`: HOST_NOT_RESOLVED;
 * - no match: NOT_RESOLVED; another element chosen: WRONG_TARGET;
 * - `right` as the only match: DIRECT_STABLE;
 * - `right` as the only rendered one of several matches (5.x's own
 *   uniqueness rule picked it): RECOVERED_STABLE;
 * - either of the two with an `nth-*` selector: POSITIONAL_STABLE;
 * - `right` chosen by document order among two or more rendered matches,
 *   or among several matches none of which is rendered: AMBIGUOUS.
 */
export function classifyPlayback(
  playback: Pick<
    AptyPlayback,
    "element" | "matchCount" | "renderedCount" | "brokenHostIndex"
  >,
  right: Element,
  hasNth: boolean,
): Exclude<VerifyVerdict, "ABSENT"> {
  const onRight = playback.element === right;
  if (playback.brokenHostIndex !== null && !onRight) return "HOST_NOT_RESOLVED";
  if (playback.matchCount === 0) return "NOT_RESOLVED";
  if (!onRight) return "WRONG_TARGET";
  if (playback.matchCount === 1) {
    return hasNth ? "POSITIONAL_STABLE" : "DIRECT_STABLE";
  }
  if (playback.renderedCount === 1) {
    return hasNth ? "POSITIONAL_STABLE" : "RECOVERED_STABLE";
  }
  return "AMBIGUOUS";
}

export interface ReplayedSelection {
  verdict: VerifyVerdict;
  /** `ordinal` when the key is shared on the live page, so the right element was chosen by its group ordinal (low confidence). */
  matchedBy?: "key" | "ordinal";
}

export interface ReplayedElementSelections {
  key: CorrelationKey;
  ordinal: number;
  byConfig: Record<string, ReplayedSelection>;
}

export interface ReplaySelectionsOptions {
  salt: string;
  frameKey: string;
  ignoredRoots?: readonly string[];
  /** The live records, when the caller already collected them with the same salt. */
  live?: LiveElementRecordsResult;
}

export interface ReplaySelectionsResult {
  replays: ReplayedElementSelections[];
  /** The live walk was cut short, so an ABSENT may be an element past the budget. */
  partial: boolean;
  /** Distinct playbacks run; identical selections share one. */
  plays: number;
}

/**
 * Play every stored selection on the live page. The presence check comes
 * first: a key (or, for a shared key, an ordinal) the page does not hold
 * is ABSENT for every config.
 */
export function replaySelections(
  root: Document,
  stored: readonly CapturedElementSelections[],
  options: ReplaySelectionsOptions,
): ReplaySelectionsResult {
  resetDesPerformanceCaches();
  const live =
    options.live ??
    collectElementRecordsWithElements(root, {
      salt: options.salt,
      frameKey: options.frameKey,
      ignoredRoots: options.ignoredRoots,
    });
  const presence = presenceIndex(live.live.map(({ record }) => record));
  const index = liveElementIndex(live.live);
  const playbacks = new Map<string, AptyPlayback>();

  const play = (selection: VerifySelection): AptyPlayback => {
    const shadowRoots = selection.hostChain ?? [];
    const cacheKey = JSON.stringify([shadowRoots, selection.selector]);
    let playback = playbacks.get(cacheKey);
    if (!playback) {
      playback = playSelection(
        { selector: selection.selector, shadowRoots },
        root,
      );
      playbacks.set(cacheKey, playback);
    }
    return playback;
  };

  const replays = stored.map(({ key, ordinal, byConfig }) => {
    const right = isPresent(key, presence) ? locate(index, key, ordinal) : null;
    const matchedBy = (index.get(key)?.length ?? 0) > 1 ? "ordinal" : "key";
    const verdicts: Record<string, ReplayedSelection> = {};
    for (const [configId, selection] of Object.entries(byConfig)) {
      verdicts[configId] = right
        ? {
            verdict: classifyPlayback(
              play(selection),
              right,
              selection.shape.hasNth,
            ),
            matchedBy,
          }
        : { verdict: "ABSENT" };
    }
    return { key, ordinal, byConfig: verdicts };
  });

  return { replays, partial: live.partial, plays: playbacks.size };
}

const MAX_AFFECT_DESCENDANTS = 200;

function nodesSelectionReads(element: Element): Element[] {
  const nodes = [element];
  for (
    let current = composedParentElement(element);
    current;
    current = composedParentElement(current)
  ) {
    nodes.push(current);
  }
  const descendants = element.querySelectorAll("*");
  for (let i = 0; i < descendants.length && i < MAX_AFFECT_DESCENDANTS; i++) {
    nodes.push(descendants[i]!);
  }
  return nodes;
}

function partialKeys(schema: DomConfigSchema | undefined): string[] {
  if (!schema || schema.partialSelectorsFunction === null) return [];
  return schema.partialSelectorsConditions.map((row) => row.key);
}

/**
 * Whether a candidate (the overrides it adds to the Baseline) can change
 * the selection of `element` (design, section 5.3, step 1): its ignore
 * tree or partial rows match an attribute or class on a node the capture
 * reads (the element, its composed ancestors and shadow hosts, and the
 * first descendants `:has()` may use), or it replaces the Baseline's
 * partial rows on such a node. A priority or scope change can reorder
 * any selection, so it always can.
 */
export function ruleCanAffect(
  candidate: DomConfigSchema,
  element: Element,
  options: { baseline?: DomConfigSchema } = {},
): boolean {
  if (
    candidate.attributePriority.length ||
    candidate.scopeRootSelectors.length
  ) {
    return true;
  }
  const ignore = compileIgnoreRules(candidate.ignoreElementSelectionConditions);
  if (ignore.status === "does-not-parse") return true;
  const partials =
    candidate.partialSelectorsFunction !== null
      ? compilePartialSelectorRows(candidate.partialSelectorsConditions)
      : null;
  const replacedPartials = new Set(
    candidate.partialSelectorsFunction !== null
      ? partialKeys(options.baseline)
      : [],
  );
  const partialAttributes = new Set([
    ...candidate.partialSelectorAttributes,
    ...(candidate.partialSelectorAttributes.length
      ? (options.baseline?.partialSelectorAttributes ?? [])
      : []),
  ]);
  if (
    ignore.status === "none" &&
    !partials &&
    replacedPartials.size === 0 &&
    partialAttributes.size === 0
  ) {
    return false;
  }
  return nodesSelectionReads(element).some((node) =>
    Array.from(node.attributes).some(({ name, value }) => {
      if (ignore.status === "compiled" && ignore.ignore(name, value))
        return true;
      if (partials?.[name]?.(name, value)) return true;
      return replacedPartials.has(name) || partialAttributes.has(name);
    }),
  );
}
