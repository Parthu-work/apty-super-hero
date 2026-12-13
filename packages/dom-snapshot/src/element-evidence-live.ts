/**
 * Element records paired with the live elements they describe, for the
 * verify sweep: a stored selection is captured on, and judged against,
 * the element whose correlation key it was recorded under. The records
 * come from `collectElementRecords` itself; the elements from a second
 * walk that applies the same exclusions, budget and order.
 */
import { composedParentElement, walkComposedTree } from "./composed-tree.js";
import {
  type CollectElementRecordsOptions,
  type CorrelationKey,
  collectElementRecords,
  ELEMENT_EVIDENCE_LIMITS,
  type ElementRecord,
  type ElementRecordsResult,
  isInteractiveElement,
} from "./element-evidence.js";
import { ignoredRootPolicy, matchIgnoredRoot } from "./ignored-roots.js";

export interface LiveElementRecord {
  record: ElementRecord;
  element: Element;
}

export interface LiveElementRecordsResult
  extends Omit<ElementRecordsResult, "records"> {
  live: LiveElementRecord[];
}

/** Live elements by correlation key, each group in ordinal order. */
export type LiveElementIndex = ReadonlyMap<CorrelationKey, readonly Element[]>;

function recordedElementsInWalkOrder(
  root: Document | ShadowRoot,
  options: CollectElementRecordsOptions,
): Element[] {
  const maxElements =
    options.maxElements ?? ELEMENT_EVIDENCE_LIMITS.maxElements;
  const policy = ignoredRootPolicy(options.ignoredRoots);
  const excluded = new Set<Element>();
  const elements: Element[] = [];
  walkComposedTree(
    root,
    (element) => {
      const parent = composedParentElement(element);
      if (
        (parent && excluded.has(parent)) ||
        matchIgnoredRoot(element, policy)
      ) {
        excluded.add(element);
        return true;
      }
      if (!isInteractiveElement(element, options.clickListenerProbe)) {
        return true;
      }
      if (elements.length >= maxElements) return false;
      elements.push(element);
      return true;
    },
    {
      maxElements: options.maxWalk ?? ELEMENT_EVIDENCE_LIMITS.maxWalk,
      skipShadowOf: (host) => excluded.has(host) || !host.shadowRoot,
    },
  );
  return elements;
}

export function collectElementRecordsWithElements(
  root: Document | ShadowRoot,
  options: CollectElementRecordsOptions,
): LiveElementRecordsResult {
  const { records, ...rest } = collectElementRecords(root, options);
  const elements = recordedElementsInWalkOrder(root, options);
  const aligned =
    elements.length === records.length &&
    records.every((record, i) => elements[i]!.localName === record.tag);
  if (!aligned) {
    throw new Error("element records and live elements are out of step");
  }
  return {
    ...rest,
    live: records.map((record, i) => ({ record, element: elements[i]! })),
  };
}

export function liveElementIndex(
  live: readonly LiveElementRecord[],
): LiveElementIndex {
  const index = new Map<CorrelationKey, Element[]>();
  for (const { record, element } of live) {
    const group = index.get(record.key);
    if (group) group.push(element);
    else index.set(record.key, [element]);
  }
  return index;
}
