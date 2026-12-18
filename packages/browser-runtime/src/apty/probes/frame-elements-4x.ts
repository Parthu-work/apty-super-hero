/**
 * The 4.x step, tool and rule elements in each child frame of the tab, as
 * that frame's player looks for them (apty-assist `player3.0/src/`): an item
 * with a frame path is looked for only in the frame the path leads to, one
 * with none only in the top page (play-flow.service.ts:272-282,
 * element-identification.helpers.ts:160-172). Runs no page code; only
 * states, booleans and depths leave a frame, never a URL.
 */
import { getFrameTree } from "../frame-tree.js";

type ElementState4x = "present" | "not_visible" | "absent" | "unknown";

export interface FrameStep4x {
  id: string;
  type: 3 | 4;
  selector: string;
  /** The item's frame selectors, outermost first; empty or absent for the top page. */
  framePath?: string[];
}

export interface FrameElements4x {
  /** The frame has no width or height: its player does nothing (element-helpers.ts:298-305). */
  zeroSize: boolean;
  /** `#letznav-script` is in the frame's own document: an injected player loads there itself. */
  snippet: boolean;
  elements: Record<string, ElementState4x>;
  /** Per item with a frame path: this frame is the one it leads to; null when a cross-origin parent hides a level. */
  onPath: Record<string, boolean | null>;
}

export interface FrameRead4x {
  /** 1 for the top page's frames, 2 for theirs, and so on. */
  depth: number;
  /** about:blank and srcdoc frames take their parent's origin. */
  sameOriginAsTop: boolean;
  /** The frame ran the read; a frame that failed, timed out or is past the cap did not. */
  answered: boolean;
  zeroSize?: boolean;
  snippet?: boolean;
  elements?: Record<string, ElementState4x>;
  onPath?: Record<string, boolean | null>;
}

const FRAME_TIMEOUT_MS = 3000;
const MAX_FRAMES = 40;

/**
 * Serialised on its own by `chrome.scripting`, so it may use nothing from
 * this module. The frame check is the player's `IFrameService.isCurrent`:
 * the frame's depth equals the path's length and, level by level, the
 * parent's lookup of that level's selector includes the frame element, in
 * the document or the shadow root that holds it.
 * @internal
 */
export function frameElements4xInPage(steps: FrameStep4x[]): FrameElements4x {
  const chain: Array<Element | null> = [];
  let view: Window = window;
  for (let guard = 0; view.parent !== view && guard < 32; guard++) {
    let frame: Element | null = null;
    try {
      frame = view.frameElement;
    } catch {
      frame = null;
    }
    chain.unshift(frame);
    view = view.parent;
  }
  const levelMatches = (frame: Element | null, selector: string) => {
    if (!frame) return null;
    try {
      const root = frame.getRootNode() as Document | ShadowRoot;
      return Array.from(root.querySelectorAll(selector)).includes(frame);
    } catch {
      return false;
    }
  };
  const onPathOf = (path: string[]): boolean | null => {
    if (chain.length !== path.length) return false;
    const levels = chain.map((frame, i) => levelMatches(frame, path[i] ?? ""));
    if (levels.includes(false)) return false;
    return levels.includes(null) ? null : true;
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
  const elements: Record<string, ElementState4x> = Object.create(null);
  const onPath: Record<string, boolean | null> = Object.create(null);
  for (const step of steps.slice(0, 200)) {
    try {
      elements[step.id] = stateOf(
        elementOf(step.type, step.selector.slice(0, 2048)),
      );
    } catch {
      elements[step.id] = "unknown";
    }
    const path = (step.framePath ?? [])
      .slice(0, 32)
      .map((s) => s.slice(0, 2048));
    if (path.length > 0) onPath[step.id] = onPathOf(path);
  }
  return {
    zeroSize: window.innerWidth <= 0 || window.innerHeight <= 0,
    snippet: document.getElementById("letznav-script") !== null,
    elements,
    onPath,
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

/**
 * Runs the read in every child frame, a time-boxed call each,
 * so a frame that does not answer is reported as such and never read as a
 * frame without the element. Extension frames are not the customer's and
 * are left out.
 */
export async function frameElements4xOnTab(
  tabId: number,
  steps: FrameStep4x[],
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
  const children = tree.filter(
    (f) => f.frameType === "child" && !/^chrome-extension:/i.test(f.url),
  );
  return Promise.all(
    children.map(async (frame, index): Promise<FrameRead4x> => {
      const origin = originOf(frame.frameId);
      const place = {
        depth: frame.depth,
        sameOriginAsTop: origin !== null && origin === topOrigin,
      };
      if (frame.errorOccurred || index >= MAX_FRAMES) {
        return { ...place, answered: false };
      }
      const read = await withinTimeout(
        chrome.scripting
          .executeScript({
            target: { tabId, frameIds: [frame.frameId] },
            func: frameElements4xInPage,
            args: [steps],
          })
          .then(([first]) => first?.result as FrameElements4x | undefined)
          .catch(() => undefined),
        FRAME_TIMEOUT_MS,
      );
      return read
        ? { ...place, answered: true, ...read }
        : { ...place, answered: false };
    }),
  );
}
