/**
 * SCR-08: the element lookups a customer script names (a CSS selector, an
 * ID, a class, a tag, a name or an XPath), counted on the tab's top frame
 * with a visibility test, and summed over its child frames. The DOM is the
 * page's in either world, so the read runs in the extension's isolated
 * world. It runs no page code, and only the counts leave the page.
 * Serialised on its own by `chrome.scripting`, so the in-page function uses
 * nothing from this module.
 */
import type { SelectorRef } from "@apty/agent-core";
import { type AuditFrame, getFrameTree } from "../frame-tree.js";

/** The lookup over every child frame that answered; `unread` frames did not. */
export interface FramesLookup {
  count: number;
  visible: boolean;
  /** A visible match in a frame of the top page's origin (R1-m11). */
  visibleSameOrigin?: boolean;
  unread: number;
}

export type LookupResult =
  | { state: "invalid" }
  | {
      state: "found";
      count: number;
      visible: boolean;
      /** Absent when the tab's frames were not listed. */
      inFrames?: FramesLookup;
    };

/** Each lookup's result by `lookupKey`; absent when the page was not read. */
export type ScriptLookups = Record<string, LookupResult>;

export const lookupKey = (ref: SelectorRef) => `${ref.how}\u0000${ref.value}`;

/** At most this many distinct lookups per case. */
export const MAX_CASE_LOOKUPS = 50;

/** @internal */
export function scriptLookupsInPage(refs: SelectorRef[]): LookupResult[] {
  const CAP = 1000;
  const shown = (el: Element): boolean => {
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    const style = getComputedStyle(el);
    return style.visibility !== "hidden" && style.display !== "none";
  };
  const of = (elements: ArrayLike<Element>): LookupResult => {
    const count = Math.min(elements.length, CAP);
    let visible = false;
    for (let i = 0; i < count && !visible; i++) {
      const el = elements[i];
      if (el && shown(el)) visible = true;
    }
    return { state: "found", count, visible };
  };
  return refs.map((ref): LookupResult => {
    try {
      switch (ref.how) {
        case "css":
          return of(document.querySelectorAll(ref.value));
        case "id": {
          const el = document.getElementById(ref.value);
          return of(el ? [el] : []);
        }
        case "class":
          return of(document.getElementsByClassName(ref.value));
        case "tag":
          return of(document.getElementsByTagName(ref.value));
        case "name":
          return of(document.getElementsByName(ref.value));
        case "xpath": {
          const snapshot = document.evaluate(
            ref.value,
            document,
            null,
            XPathResult.ORDERED_NODE_SNAPSHOT_TYPE,
            null,
          );
          const nodes: Element[] = [];
          for (let i = 0; i < Math.min(snapshot.snapshotLength, CAP); i++) {
            const node = snapshot.snapshotItem(i);
            if (node instanceof Element) nodes.push(node);
          }
          return of(nodes);
        }
        default:
          return { state: "invalid" };
      }
    } catch {
      return { state: "invalid" };
    }
  });
}

const MAX_FRAMES = 30;
const FRAME_TIMEOUT_MS = 2000;

async function readFrame(
  tabId: number,
  frameId: number,
  asked: SelectorRef[],
): Promise<LookupResult[] | undefined> {
  const read = chrome.scripting
    .executeScript({
      target: { tabId, frameIds: [frameId] },
      func: scriptLookupsInPage,
      args: [asked],
    })
    .then(([first]) => first?.result as LookupResult[] | undefined)
    .catch(() => undefined);
  const results = await Promise.race([
    read,
    new Promise<undefined>((resolve) =>
      setTimeout(() => resolve(undefined), FRAME_TIMEOUT_MS),
    ),
  ]);
  return Array.isArray(results) ? results : undefined;
}

/** The child frames' answers for one lookup, summed. */
function framesLookup(
  reads: ReadonlyArray<LookupResult[] | undefined>,
  index: number,
  sameOrigin: readonly boolean[],
): FramesLookup {
  const sum: FramesLookup = {
    count: 0,
    visible: false,
    visibleSameOrigin: false,
    unread: 0,
  };
  reads.forEach((read, at) => {
    const result = read?.[index];
    if (!result) sum.unread += 1;
    else if (result.state === "found") {
      sum.count += result.count;
      sum.visible ||= result.visible;
      if (sameOrigin[at]) sum.visibleSameOrigin ||= result.visible;
    }
  });
  return sum;
}

export async function scriptLookupsOnTab(
  tabId: number | undefined,
  refs: readonly SelectorRef[],
): Promise<ScriptLookups | undefined> {
  if (tabId === undefined || refs.length === 0) return undefined;
  const asked = refs.slice(0, MAX_CASE_LOOKUPS);
  try {
    const [top, tree] = await Promise.all([
      readFrame(tabId, 0, asked),
      getFrameTree(tabId).catch(() => undefined),
    ]);
    if (!top) return undefined;
    const children = (tree ?? []).filter(
      (f) => f.frameType === "child" && !/^chrome-extension:/i.test(f.url),
    );
    // about: frames take their parent's origin; the top frame's is the page's.
    const byId = new Map((tree ?? []).map((f) => [f.frameId, f]));
    const originOf = (
      frame: AuditFrame | undefined,
      guard = 0,
    ): string | null =>
      frame && /^about:/i.test(frame.url) && guard < 32
        ? originOf(byId.get(frame.parentFrameId), guard + 1)
        : (frame?.origin ?? null);
    const topOrigin = tree?.find((f) => f.frameType === "top")?.origin ?? null;
    const sameOrigin = children.map((frame) => {
      const origin = originOf(frame);
      return origin !== null && origin === topOrigin;
    });
    const reads = await Promise.all(
      children.map((frame, index) =>
        frame.errorOccurred || index >= MAX_FRAMES
          ? undefined
          : readFrame(tabId, frame.frameId, asked),
      ),
    );
    return Object.fromEntries(
      asked.flatMap((ref, i) => {
        const result = top[i];
        if (!result) return [];
        return [
          [
            lookupKey(ref),
            tree && result.state === "found"
              ? { ...result, inFrames: framesLookup(reads, i, sameOrigin) }
              : result,
          ] as const,
        ];
      }),
    );
  } catch {
    return undefined;
  }
}
