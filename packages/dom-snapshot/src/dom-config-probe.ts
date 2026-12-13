/**
 * How a settled page keeps changing, for DOM Config's debounce and Ignore
 * DOM events (R2.3): mutation bursts, the elements the mutations happened
 * on, and the rate of hover, pointer, scroll and resize events, over a
 * short window after the page settles. Mutations inside noise subtrees
 * (Apty, extensions, overlay vendors), and those Apty itself never reacts
 * to, are not counted. Armed, captured and disarmed like the route probe.
 *
 * An automatic capture has no human input: nobody moves the mouse or
 * scrolls, so event rates are usually zero, and the report says "none
 * measured" rather than "none" (DOM Config D6).
 */
import { now } from "./collector-budget.js";
import { lightTreeElements, walkComposedTree } from "./composed-tree.js";
import type {
  BehaviorProbe,
  BurstSpan,
  MutationBurst,
  MutationSource,
} from "./dom-profile-types.js";
import {
  type IgnoredRootMatcher,
  ignoredRootOf,
  ignoredRootPolicy,
} from "./ignored-roots.js";
import { shadowRootOf } from "./shadow-roots.js";

export const DEFAULT_PROBE_WINDOW_MS = 3_000;

/** Mutation callbacks closer together than this belong to one burst. */
export const PROBE_BURST_GAP_MS = 100;

/** Events counted, and only when they actually fire. */
const PROBED_EVENTS = [
  "mousemove",
  "mouseover",
  "mouseout",
  "pointermove",
  "pointerover",
  "pointerout",
  "scroll",
  "wheel",
  "resize",
  "touchmove",
] as const;

/** Attribute changes Apty's `DomChangeService` drops before any condition is read. */
const APTY_IGNORED_ATTRIBUTE_CHANGES = new Set([
  "aria-description",
  "data-qa",
  "data-popper-placement",
  "data-apty-qa",
]);

const APTY_IGNORED_CLASS = "apty-player-ignored-element";

const PROBE_LIMITS = {
  maxSources: 40,
  maxSourceClasses: 5,
  maxSourceText: 80,
  maxAttributeNames: 10,
  maxDescendants: 1_000,
  maxInteractive: 50,
  /** Elements given an index in the per-capture source table; later ones are unattributed. */
  maxTrackedSources: 2_000,
  /** Sources recorded per observer callback; the rest of that callback is unattributed. */
  maxCallbackSources: 50,
  maxBurstSources: 20,
  maxSpansPerSource: 20,
} as const;

const INTERACTIVE =
  "a[href],button,input,select,textarea,summary,[contenteditable=''],[contenteditable='true'],[role='button'],[role='link'],[role='menuitem'],[role='tab'],[role='checkbox'],[role='radio'],[role='combobox'],[role='option'],[tabindex]:not([tabindex='-1'])";

export interface BehaviorProbeOptions {
  windowMs?: number;
  /** Settings → Troubleshooting entries, on top of the default noise list. */
  ignoredRoots?: readonly string[];
  /** The clock; tests pass their own. */
  clock?: () => number;
}

export interface BehaviorProbeHandle {
  capture(): BehaviorProbe;
  disarm(): void;
}

function elementOf(node: Node | null): Element | null {
  if (!node) return null;
  if (node.nodeType === Node.ELEMENT_NODE) return node as Element;
  const parent = node.parentNode;
  if (!parent) return null;
  if (parent.nodeType === Node.DOCUMENT_FRAGMENT_NODE) {
    return (parent as ShadowRoot).host ?? null;
  }
  return parent.nodeType === Node.ELEMENT_NODE ? (parent as Element) : null;
}

function isNoise(
  node: Node | null,
  policy: readonly IgnoredRootMatcher[],
): boolean {
  const element = elementOf(node);
  return element !== null && ignoredRootOf(element, policy) !== null;
}

/** Apty drops a change on, or anywhere inside, an element carrying its ignore class. */
function insideAptyIgnored(element: Element): boolean {
  return element.closest?.(`.${APTY_IGNORED_CLASS}`) != null;
}

function shortText(value: string): string {
  return value.length > PROBE_LIMITS.maxSourceText
    ? `${value.slice(0, PROBE_LIMITS.maxSourceText)}…`
    : value;
}

/** Descendants matching `selector`, read lazily so a large subtree stops costing at `max`. */
function countUpTo(root: Element, selector: string, max: number): number {
  let count = 0;
  for (const { element } of lightTreeElements(root)) {
    if (selector !== "*" && !element.matches(selector)) continue;
    if (++count >= max) break;
  }
  return count;
}

interface SourceStats {
  mutations: number;
  callbacks: number;
  attributeNames: Set<string>;
}

function describeSource(element: Element, stats: SourceStats): MutationSource {
  const classes = (element.getAttribute("class") ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, PROBE_LIMITS.maxSourceClasses)
    .map(shortText);
  return {
    tag: element.localName,
    ...(element.id ? { id: shortText(element.id) } : {}),
    ...(classes.length ? { classes } : {}),
    attributeNames: [...stats.attributeNames]
      .sort()
      .slice(0, PROBE_LIMITS.maxAttributeNames),
    mutations: stats.mutations,
    callbacks: stats.callbacks,
    descendants: countUpTo(element, "*", PROBE_LIMITS.maxDescendants),
    interactive:
      (element.matches(INTERACTIVE) ? 1 : 0) +
      countUpTo(element, INTERACTIVE, PROBE_LIMITS.maxInteractive),
  };
}

interface Callback {
  at: number;
  count: number;
  /** Indices in the per-capture source table. */
  sources: number[];
  /** Some of its changes have no index: beyond a cap, or on no element. */
  unattributed: boolean;
}

type Span = [start: number, end: number];

function addSpan(spans: Span[], at: number): void {
  const last = spans.at(-1);
  if (
    last &&
    (at - last[1] <= PROBE_BURST_GAP_MS ||
      spans.length >= PROBE_LIMITS.maxSpansPerSource)
  ) {
    last[1] = Math.max(last[1], at);
  } else {
    spans.push([at, at]);
  }
}

function mergeSpans(spans: Span[]): Span[] {
  const merged: Span[] = [];
  for (const [start, end] of [...spans].sort((a, b) => a[0] - b[0])) {
    const last = merged.at(-1);
    if (last && start - last[1] <= PROBE_BURST_GAP_MS) {
      last[1] = Math.max(last[1], end);
    } else {
      merged.push([start, end]);
    }
  }
  return merged;
}

/** Which output sources took part in one burst, and when; sources past the caps fold into `null`. */
function burstSources(
  group: Callback[],
  outputIndex: (tableIndex: number) => number | undefined,
): Pick<MutationBurst, "sourceIds" | "spans"> {
  const first = group[0]!.at;
  const bySource = new Map<number, Span[]>();
  const unattributed: Span[] = [];
  for (const callback of group) {
    const offset = callback.at - first;
    let missed = callback.unattributed;
    const seen = new Set<number>();
    for (const tableIndex of callback.sources) {
      const index = outputIndex(tableIndex);
      if (index === undefined) {
        missed = true;
        continue;
      }
      if (seen.has(index)) continue;
      seen.add(index);
      const spans = bySource.get(index) ?? [];
      addSpan(spans, offset);
      bySource.set(index, spans);
    }
    if (missed) addSpan(unattributed, offset);
  }
  const ids = [...bySource.keys()].sort((a, b) => a - b);
  const kept = ids.slice(0, PROBE_LIMITS.maxBurstSources);
  for (const index of ids.slice(PROBE_LIMITS.maxBurstSources)) {
    unattributed.push(...bySource.get(index)!);
  }
  const round = (source: number | null, [start, end]: Span): BurstSpan => ({
    source,
    startMs: Math.round(start),
    endMs: Math.round(end),
  });
  return {
    sourceIds: kept,
    spans: [
      ...kept.flatMap((index) =>
        bySource.get(index)!.map((span) => round(index, span)),
      ),
      ...mergeSpans(unattributed).map((span) => round(null, span)),
    ],
  };
}

function bursts(
  callbacks: Callback[],
  outputIndex: (tableIndex: number) => number | undefined,
): {
  bursts: MutationBurst[];
  gaps: number[];
} {
  const found: Callback[][] = [];
  for (const callback of callbacks) {
    const current = found.at(-1);
    if (current && callback.at - current.at(-1)!.at <= PROBE_BURST_GAP_MS) {
      current.push(callback);
    } else {
      found.push([callback]);
    }
  }
  const firstOf = (group: Callback[]) => group[0]!.at;
  const lastOf = (group: Callback[]) => group.at(-1)!.at;
  return {
    bursts: found.map((group) => ({
      durationMs: Math.round(lastOf(group) - firstOf(group)),
      mutationCount: group.reduce((sum, c) => sum + c.count, 0),
      ...burstSources(group, outputIndex),
    })),
    gaps: found
      .slice(1)
      .map((group, i) => Math.round(firstOf(group) - lastOf(found[i]!))),
  };
}

/** Start watching `doc` (and every shadow root in it now) until `disarm`. */
export function armBehaviorProbe(
  doc: Document,
  options: BehaviorProbeOptions = {},
): BehaviorProbeHandle {
  const clock = options.clock ?? now;
  const windowMs = options.windowMs ?? DEFAULT_PROBE_WINDOW_MS;
  const policy = ignoredRootPolicy(options.ignoredRoots);
  const armedAt = clock();
  const callbacks: Callback[] = [];
  const events = new Map<string, number>();
  const sources = new Map<Element, SourceStats>();
  const table = new Map<Element, number>();
  const tableElements: Element[] = [];
  const tableIndexOf = (element: Element): number | undefined => {
    const known = table.get(element);
    if (known !== undefined) return known;
    if (tableElements.length >= PROBE_LIMITS.maxTrackedSources) return;
    table.set(element, tableElements.length);
    tableElements.push(element);
    return tableElements.length - 1;
  };

  const record = (records: MutationRecord[]) => {
    let count = 0;
    let unattributed = false;
    const touched = new Set<Element>();
    for (const r of records) {
      if (isNoise(r.target, policy)) continue;
      if (
        r.type === "attributes" &&
        APTY_IGNORED_ATTRIBUTE_CHANGES.has(r.attributeName ?? "")
      ) {
        continue;
      }
      const element = elementOf(r.target);
      if (element && insideAptyIgnored(element)) continue;
      count++;
      if (!element) {
        unattributed = true;
        continue;
      }
      const stats = sources.get(element) ?? {
        mutations: 0,
        callbacks: 0,
        attributeNames: new Set<string>(),
      };
      stats.mutations++;
      if (r.type === "attributes" && r.attributeName) {
        stats.attributeNames.add(r.attributeName);
      }
      if (!touched.has(element)) {
        stats.callbacks++;
        touched.add(element);
      }
      sources.set(element, stats);
    }
    if (count === 0) return;
    const indices: number[] = [];
    for (const element of touched) {
      const index =
        indices.length < PROBE_LIMITS.maxCallbackSources
          ? tableIndexOf(element)
          : undefined;
      if (index === undefined) unattributed = true;
      else indices.push(index);
    }
    callbacks.push({ at: clock(), count, sources: indices, unattributed });
  };
  const observer = new MutationObserver(record);
  const watch = { subtree: true, childList: true, attributes: true };
  observer.observe(doc, watch);
  walkComposedTree(doc, (element) => {
    const root = shadowRootOf(element);
    if (root) observer.observe(root, watch);
  });

  const onEvent = (event: Event) => {
    if (isNoise(event.target instanceof Node ? event.target : null, policy)) {
      return;
    }
    events.set(event.type, (events.get(event.type) ?? 0) + 1);
  };
  const view = doc.defaultView;
  for (const type of PROBED_EVENTS) {
    view?.addEventListener(type, onEvent, { capture: true, passive: true });
  }

  return {
    capture() {
      record(observer.takeRecords());
      const elapsedMs = Math.max(0, clock() - armedAt);
      const seconds = elapsedMs / 1000;
      const eventRates: Record<string, number> = {};
      for (const [type, count] of [...events].sort(([a], [b]) =>
        a < b ? -1 : a > b ? 1 : 0,
      )) {
        eventRates[type] =
          seconds > 0 ? Math.round((count / seconds) * 100) / 100 : count;
      }
      const listed = [...sources]
        .filter(([element]) => element.isConnected)
        .sort(
          ([, a], [, b]) =>
            b.callbacks - a.callbacks || b.mutations - a.mutations,
        )
        .slice(0, PROBE_LIMITS.maxSources);
      const listedIndex = new Map(
        listed.map(([element], index) => [element, index]),
      );
      const { bursts: mutationBursts, gaps } = bursts(callbacks, (i) =>
        listedIndex.get(tableElements[i]!),
      );
      const mutationSources = listed.map(([element, stats]) =>
        describeSource(element, stats),
      );
      return {
        ran: true,
        windowMs,
        mutationBursts,
        burstGapsMs: gaps,
        eventRates,
        ranToCompletion: elapsedMs >= windowMs,
        mutationSources,
      };
    },
    disarm() {
      observer.disconnect();
      for (const type of PROBED_EVENTS) {
        view?.removeEventListener(type, onEvent, { capture: true });
      }
    },
  };
}
