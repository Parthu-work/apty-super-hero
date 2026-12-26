/**
 * The 4.x step, tool and rule elements in each child frame of the tab, as
 * that frame's player looks for them (apty-assist `player3.0/src/`): an item
 * with a frame path is looked for only in the frame the path leads to, one
 * with none only in the top page (play-flow.service.ts:273-283,
 * element-identification.helpers.ts:160-172). Runs no page code; only
 * states, booleans, depths and frame ids leave a frame, never a URL.
 */
import { getFrameTree } from "../frame-tree.js";

type ElementState4x = "present" | "not_visible" | "absent" | "unknown";

/** A 4.x step element and those above it within its root: what the 4.x player's Ignore DOM events test reads on each. */
export interface IgnoreChain4x {
  elements: { tag: string; id: string; className: string }[];
  /** A value was longer than the read keeps, or the walk stopped short. */
  cut?: true;
}

export interface FrameStep4x {
  id: string;
  type: 3 | 4;
  selector: string;
  /** The item's frame selectors, outermost first, no empty entries; empty or absent for the top page. */
  framePath?: string[];
}

/** A frame element as the document that holds it reads it. */
export interface FrameOwner4x {
  /** `pm_view_content` or `apty-ignore-element` (player3.0 constants.ts:94-95). */
  ignoredId: boolean;
  /** A rich-text editor frame the injected player skips (injected.helpers.ts:73-75). */
  rte: boolean;
  /** Computed `display: none` or `visibility: hidden`, which the injected player skips before HIDDEN_FRAMES_FROM (injected.helpers.ts:220-235). */
  hidden: boolean;
  /** It takes no space (`offsetWidth` and `offsetHeight` 0), which it skips from then on. */
  noBox: boolean;
  /** Held in a shadow root, where the injected player looks only when shadow DOM support is on (element-helpers.ts:486-510). */
  inShadow: boolean;
}

interface OwnedFrame4x extends FrameOwner4x {
  /** Apty's own isolation frame (`#letznav-frame-script`, `#letznav-iframe-script`). */
  apty: boolean;
}

export interface FrameElements4x {
  /** The frame has no width or height: its player does nothing (element-helpers.ts:298-305). */
  zeroSize: boolean;
  /** `#letznav-script` is in the frame's own document: an injected player loads there itself. */
  snippet: boolean;
  elements: Record<string, ElementState4x>;
  /** With the ignore-chain ask: each found element's chain, by item. */
  chains?: Record<string, IgnoreChain4x>;
  /** Per item whose frame path goes below this document: the frame ids of its frames that pass the next level's selector. */
  owned: Record<string, number[]>;
  /** Per item: a frame element passed the next level's selector but its frame id could not be read. */
  unjoined: Record<string, true>;
  /** This document's frame elements, by the frame id each hosts. */
  frames: Record<string, OwnedFrame4x>;
}

export interface FrameRead4x {
  /** 1 for the top page's frames, 2 for theirs, and so on. */
  depth: number;
  /** The frame's origin and path (ADM4-01); absent for an address that does not parse. */
  url?: string;
  /** about:blank and srcdoc frames take their parent's origin. */
  sameOriginAsTop: boolean;
  /** The frame ran the read; a frame that failed, timed out or is past the cap did not. */
  answered: boolean;
  /** An about:, data: or blob: document, which a content script that does not ask for those skips. */
  scriptless?: boolean;
  /** The frame element as its parent reads it; null when the parent did not answer. */
  owner?: FrameOwner4x | null;
  sameOriginAsParent?: boolean;
  /** A frame above this one is cross-origin to the top page. */
  crossOriginAbove?: boolean;
  /** A frame above this one carries an ignored id or sits in a shadow root; null when a parent did not answer. */
  skippedAbove?: "ignored" | "shadow" | null | false;
  /** A frame above this one is `hidden`, or `noBox`. */
  hiddenAbove?: boolean;
  noBoxAbove?: boolean;
  zeroSize?: boolean;
  snippet?: boolean;
  elements?: Record<string, ElementState4x>;
  /** ADM4-03: each found element's chain, by item. */
  chains?: Record<string, IgnoreChain4x>;
  /** Per item with a frame path: this frame is the one it leads to; null when a document above did not answer. */
  onPath?: Record<string, boolean | null>;
  /** ADM4-01, set from the files for a cross-origin frame: whether the Client's build covers its address. Absent when the files do not say. */
  built?: { covered: true } | { covered: false; fix: string };
}

const FRAME_TIMEOUT_MS = 3000;
const MAX_FRAMES = 40;

/**
 * Serialised on its own by `chrome.scripting`, so it may use nothing from
 * this module. Each level of the player's `IFrameService.isCurrent` is
 * decided here, in the document that holds the frame: the level's
 * selector, run in the document and its open shadow roots, must include
 * the frame element (extension-core `isCurrentCalc` and its helper `m`,
 * bundled in react-components/workflows/static-4.24.3/workflows.js). The
 * frame element is joined to the frame it hosts with
 * `chrome.runtime.getFrameId`, so a cross-origin child is decided too.
 * @internal
 */
export function frameElements4xInPage(
  steps: FrameStep4x[],
  depth: number,
  readElements: boolean,
  ignoreChain = false,
): FrameElements4x {
  const roots: Array<Document | ShadowRoot> = [document];
  for (let i = 0; i < roots.length && i < 500; i++) {
    for (const el of Array.from(roots[i]?.querySelectorAll("*") ?? [])) {
      if (el.shadowRoot) roots.push(el.shadowRoot);
    }
  }
  const frameIdOf = (el: Element): number | null => {
    try {
      const id = (
        chrome.runtime as unknown as { getFrameId?: (t: Element) => number }
      ).getFrameId?.(el);
      return typeof id === "number" && id > 0 ? id : null;
    } catch {
      return null;
    }
  };
  const frames: Record<string, OwnedFrame4x> = Object.create(null);
  for (const root of roots) {
    for (const el of Array.from(root.querySelectorAll("iframe, frame"))) {
      const id = frameIdOf(el);
      if (id === null) continue;
      const style = getComputedStyle(el);
      frames[id] = {
        apty:
          el.id === "letznav-frame-script" || el.id === "letznav-iframe-script",
        ignoredId:
          el.id === "pm_view_content" || el.id === "apty-ignore-element",
        rte:
          el.classList.contains("cke_wysiwyg_frame") ||
          (el.getAttribute("src") ?? "").includes("hcmUI/afr/blank.html"),
        hidden: style.display === "none" || style.visibility === "hidden",
        noBox:
          (el as HTMLElement).offsetWidth === 0 &&
          (el as HTMLElement).offsetHeight === 0,
        inShadow: root !== document,
      };
    }
  }
  const levelHits = (selector: string) => {
    const ids = new Set<number>();
    let unjoined = false;
    for (const root of roots) {
      let found: Element[];
      try {
        found = Array.from(root.querySelectorAll(selector));
      } catch {
        return { ids: [], unjoined: false };
      }
      for (const el of found) {
        if (!/^(i?frame)$/i.test(el.tagName)) continue;
        const id = frameIdOf(el);
        if (id === null) unjoined = true;
        else ids.add(id);
      }
    }
    return { ids: [...ids], unjoined };
  };
  const elementOf = (type: 3 | 4, selector: string): Element | null => {
    if (type === 3) return document.querySelector(selector);
    return document.evaluate(
      selector,
      document,
      null,
      XPathResult.FIRST_ORDERED_NODE_TYPE,
      null,
    ).singleNodeValue as Element | null;
  };
  // The top read's nine-point hit test (element-identification.utils.ts:99-188).
  const stateOf = (el: Element | null): ElementState4x => {
    if (!el) return "absent";
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return "absent";
    let hits = 0;
    for (const fx of [0.1, 0.5, 0.9]) {
      for (const fy of [0.1, 0.5, 0.9]) {
        const at = document.elementFromPoint(
          rect.left + rect.width * fx,
          rect.top + rect.height * fy,
        );
        if (at && (at === el || el.contains(at))) hits++;
      }
    }
    return hits >= 6 ? "present" : "not_visible";
  };
  // ADM4-03 on the target: the element and those above it within its root,
  // as the 4.x player's Ignore DOM events test reads each change's target
  // (dom-tracking.service.ts:55-71). A shadow root ends the walk: a change
  // made directly in it has no class, id or tag.
  const chainOf = (el: Element | null): IgnoreChain4x | undefined => {
    if (!el) return undefined;
    const chain: IgnoreChain4x["elements"] = [];
    let cut = false;
    let at: Element | null = el;
    while (at && chain.length < 200) {
      const className = (at as HTMLElement).className;
      const cls = typeof className === "string" ? className : "";
      if (cls.length > 2000 || at.id.length > 2000) cut = true;
      chain.push({
        tag: at.tagName.toLowerCase(),
        id: at.id.slice(0, 2000),
        className: cls.slice(0, 2000),
      });
      at = at.parentElement;
    }
    if (at) cut = true;
    return cut ? { elements: chain, cut: true } : { elements: chain };
  };
  const elements: Record<string, ElementState4x> = Object.create(null);
  const chains: Record<string, IgnoreChain4x> = Object.create(null);
  const owned: Record<string, number[]> = Object.create(null);
  const unjoined: Record<string, true> = Object.create(null);
  for (const step of steps.slice(0, 200)) {
    if (readElements) {
      try {
        const el = elementOf(step.type, step.selector.slice(0, 2048));
        elements[step.id] = stateOf(el);
        const chain = ignoreChain ? chainOf(el) : undefined;
        if (chain) chains[step.id] = chain;
      } catch {
        elements[step.id] = "unknown";
      }
    }
    const level = step.framePath?.[depth];
    if (!level) continue;
    const hits = levelHits(level.slice(0, 2048));
    owned[step.id] = hits.ids;
    if (hits.unjoined) unjoined[step.id] = true;
  }
  return {
    zeroSize: window.innerWidth <= 0 || window.innerHeight <= 0,
    snippet: document.getElementById("letznav-script") !== null,
    elements,
    ...(ignoreChain ? { chains } : {}),
    owned,
    unjoined,
    frames,
  };
}

function withinTimeout<T>(
  work: Promise<T>,
  ms: number,
): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), ms);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

const SCRIPTLESS = /^(about|data|blob):/i;

const originPathOf = (url: string): string | undefined => {
  try {
    const parsed = new URL(url);
    return parsed.origin === "null"
      ? undefined
      : `${parsed.origin}${parsed.pathname}`;
  } catch {
    return undefined;
  }
};

/**
 * Runs the read in the top page and every child frame, a time-boxed call
 * each, so a frame that does not answer is reported as such and never read
 * as a frame without the element. Whether a frame is the one an item's
 * path leads to is put together level by level from the reads of the
 * documents above it. Extension frames and Apty's own isolation frames
 * (inject/elements.ts:31-54, injected.helpers.ts:128-151), where the player
 * never looks for elements, are left out.
 */
export async function frameElements4xOnTab(
  tabId: number,
  steps: FrameStep4x[],
  ignoreChain = false,
): Promise<FrameRead4x[] | undefined> {
  if (steps.length === 0) return undefined;
  const tree = await getFrameTree(tabId);
  if (!tree) return undefined;
  const byId = new Map(tree.map((f) => [f.frameId, f]));
  const originOf = (frameId: number, guard = 0): string | null => {
    const frame = byId.get(frameId);
    if (!frame) return null;
    return /^about:/i.test(frame.url) && frame.parentFrameId >= 0 && guard < 32
      ? originOf(frame.parentFrameId, guard + 1)
      : frame.origin;
  };
  const topOrigin = originOf(0);
  const asked = tree.filter(
    (f) =>
      f.frameType === "top" ||
      (f.frameType === "child" && !/^chrome-extension:/i.test(f.url)),
  );
  const reads = new Map<number, FrameElements4x>();
  await Promise.all(
    asked.map(async (frame, index) => {
      if (frame.errorOccurred || index > MAX_FRAMES) return;
      const read = await withinTimeout(
        chrome.scripting
          .executeScript({
            target: { tabId, frameIds: [frame.frameId] },
            func: frameElements4xInPage,
            args: [
              steps,
              frame.depth,
              frame.frameType === "child",
              ignoreChain,
            ],
          })
          .then(([first]) => first?.result as FrameElements4x | undefined)
          .catch(() => undefined),
        FRAME_TIMEOUT_MS,
      );
      if (read) reads.set(frame.frameId, read);
    }),
  );
  const parentOf = (frameId: number) => byId.get(frameId)?.parentFrameId ?? -1;
  const ownerOf = (frameId: number): OwnedFrame4x | null =>
    reads.get(parentOf(frameId))?.frames[frameId] ?? null;
  const ancestorsOf = (frameId: number) => {
    const chain: number[] = [];
    for (let at = parentOf(frameId); at > 0 && chain.length < 32; ) {
      chain.push(at);
      at = parentOf(at);
    }
    return chain;
  };
  const onPathOf = (frameId: number, step: FrameStep4x) => {
    let unknown = false;
    for (let at = frameId, guard = 0; at > 0 && guard < 32; guard++) {
      const parent = reads.get(parentOf(at));
      const hits = parent?.owned[step.id];
      if (!parent || !hits) unknown = true;
      else if (!hits.includes(at)) {
        if (!parent.unjoined[step.id]) return false;
        unknown = true;
      }
      at = parentOf(at);
    }
    return unknown ? null : true;
  };
  const isApty = (frameId: number) =>
    [frameId, ...ancestorsOf(frameId)].some((id) => ownerOf(id)?.apty);
  const withPath = steps.filter((s) => (s.framePath?.length ?? 0) > 0);
  return asked
    .filter((f) => f.frameType === "child" && !isApty(f.frameId))
    .map((frame): FrameRead4x => {
      const origin = originOf(frame.frameId);
      const above = ancestorsOf(frame.frameId);
      const owners = above.map(ownerOf);
      const owner = ownerOf(frame.frameId);
      const onPath: Record<string, boolean | null> = Object.create(null);
      for (const step of withPath) {
        onPath[step.id] =
          frame.depth === step.framePath?.length
            ? onPathOf(frame.frameId, step)
            : false;
      }
      const place: FrameRead4x = {
        depth: frame.depth,
        ...(originPathOf(frame.url) ? { url: originPathOf(frame.url) } : {}),
        sameOriginAsTop: origin !== null && origin === topOrigin,
        answered: false,
        scriptless: SCRIPTLESS.test(frame.url),
        owner: owner && {
          ignoredId: owner.ignoredId,
          rte: owner.rte,
          hidden: owner.hidden,
          noBox: owner.noBox,
          inShadow: owner.inShadow,
        },
        sameOriginAsParent:
          origin !== null && origin === originOf(frame.parentFrameId),
        crossOriginAbove: above.some((id) => originOf(id) !== topOrigin),
        hiddenAbove: owners.some((o) => o?.hidden),
        noBoxAbove: owners.some((o) => o?.noBox),
        skippedAbove: owners.some((o) => o?.ignoredId)
          ? "ignored"
          : owners.some((o) => !o)
            ? null
            : owners.some((o) => o?.inShadow)
              ? "shadow"
              : false,
        onPath,
      };
      const read = reads.get(frame.frameId);
      return read
        ? {
            ...place,
            answered: true,
            zeroSize: read.zeroSize,
            snippet: read.snippet,
            elements: read.elements,
            ...(read.chains ? { chains: read.chains } : {}),
          }
        : place;
    });
}
