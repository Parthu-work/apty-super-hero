/**
 * Where the 4.x player looks for an item's element, decided from the top
 * read and each child frame's (apty-assist `player3.0/src/`). An item with
 * a frame path is looked for only in the frame its path leads to; one with
 * none only in the top page (`isCorrectFrame`, play-flow.service.ts:272-282;
 * launchers.service.ts:70, validations.service.ts:188, rule-engine.service.ts:92).
 * Elements selected by type 3 (CSS) or 4 (XPath) name their frames in
 * `iFramePath`, split on commas (element-identification.helpers.ts:160-172).
 */
import type { FrameRead4x } from "../probes/frame-elements-4x.js";
import { type Rec, records, text } from "./pack-kit.js";
import type { ElementOnPage, PageFacts4x } from "./page-facts-4x.js";

export interface FramePlace4x {
  /** 0 for the top page. */
  depth: number;
  sameOriginAsTop: boolean;
}

export type ElementWhere4x =
  | { kind: "unprobed" }
  /** No frame path: the top page's answer, and a frame that has the element when the top page does not. */
  | { kind: "top"; state: ElementOnPage; inFrame?: FramePlace4x }
  | {
      kind: "frame";
      state: ElementOnPage;
      place: FramePlace4x;
      zeroSize: boolean;
      snippet: boolean;
    }
  /**
   * No frame on the page is the one the path leads to. `silent`: a frame
   * at that depth did not answer or a cross-origin parent hid a level;
   * `no-depth`: the page has no frame that deep; `no-match`: frames that
   * deep exist but none passes the path's selectors.
   */
  | {
      kind: "no-frame";
      why: "silent" | "no-depth" | "no-match";
      levels: number;
      silent: number;
      elsewhere?: FramePlace4x;
    };

/** The player's frame path for an item (element-identification.helpers.ts:160-172, element-helpers.ts:29). */
export function framePath4x(rec: Rec): string[] {
  const type = Number(rec.elementIdentificationType) || 1;
  if (type === 1 || type === 5) {
    const frames = Array.isArray(rec.frames)
      ? rec.frames
      : (rec.element as Rec | undefined)?.frames;
    return records(frames).map((f) => text(f.attachIn) ?? "");
  }
  const path = text(rec.iFramePath) ?? text(rec.IFramePath);
  return path ? path.split(",") : [];
}

const isFound = (state: ElementOnPage | undefined) =>
  state === "present" || state === "not_visible";

const placeOf = (frame: FrameRead4x): FramePlace4x => ({
  depth: frame.depth,
  sameOriginAsTop: frame.sameOriginAsTop,
});

export function elementWhere4x(
  page: PageFacts4x,
  id: string,
  path: readonly string[],
): ElementWhere4x {
  const top = page.elements?.[id];
  if (top === undefined) return { kind: "unprobed" };
  const frames = page.frames;
  if (path.length === 0) {
    const inFrame =
      top === "absent"
        ? frames?.find((f) => f.answered && isFound(f.elements?.[id]))
        : undefined;
    return inFrame
      ? { kind: "top", state: top, inFrame: placeOf(inFrame) }
      : { kind: "top", state: top };
  }
  if (!frames) return { kind: "unprobed" };
  const target = frames.find((f) => f.answered && f.onPath?.[id] === true);
  if (target) {
    return {
      kind: "frame",
      state: target.elements?.[id] ?? "unknown",
      place: placeOf(target),
      zeroSize: target.zeroSize === true,
      snippet: target.snippet === true,
    };
  }
  const deep = frames.filter((f) => f.depth === path.length);
  const silent = deep.filter(
    (f) => !f.answered || f.onPath?.[id] == null,
  ).length;
  const other = frames.find(
    (f) => f.answered && f.onPath?.[id] === false && isFound(f.elements?.[id]),
  );
  const elsewhere = isFound(top)
    ? { depth: 0, sameOriginAsTop: true }
    : other && placeOf(other);
  return {
    kind: "no-frame",
    why: silent > 0 ? "silent" : deep.length === 0 ? "no-depth" : "no-match",
    levels: path.length,
    silent,
    ...(elsewhere ? { elsewhere } : {}),
  };
}

export function placeText(place: FramePlace4x): string {
  if (place.depth === 0) return "the top page";
  const origin = place.sameOriginAsTop ? "same-origin" : "cross-origin";
  return `a ${origin} frame ${place.depth} level${place.depth === 1 ? "" : "s"} deep`;
}

/**
 * Whether the page's player can look in a frame. The Extension player runs
 * in every frame (manifests/manifest.json:30, `all_frames`); the injected
 * one reaches a child frame only through its DOM, which a cross-origin
 * frame refuses (injected.helpers.ts:51-63, 128-168), unless the frame's
 * own page carries the snippet.
 */
export type FrameReach4x = "reachable" | "unreachable" | "unknown";

export function frameReach4x(
  where: Extract<ElementWhere4x, { kind: "frame" }>,
  mode: PageFacts4x["mode"],
): FrameReach4x {
  if (where.place.sameOriginAsTop || mode === "extension") return "reachable";
  if (mode === "injected" && !where.snippet) return "unreachable";
  return "unknown";
}

export const INJECTED_FRAMES =
  "The injected 4.x player loads itself into a child frame through the frame's document, which a cross-origin frame does not give it (injected.helpers.ts:51-63, 128-168)";
