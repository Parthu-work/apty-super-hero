/**
 * Where the 4.x player looks for an item's element, decided from the top
 * read and each child frame's (apty-assist `player3.0/src/`). An item with
 * a frame path is looked for only in the frame its path leads to; one with
 * none only in the top page (`isCorrectFrame`, play-flow.service.ts:273-283;
 * launchers.service.ts:70, validations.service.ts:188, rule-engine.service.ts:92).
 * Elements selected by type 3 (CSS) or 4 (XPath) name their frames in
 * `iFramePath`, split on commas (element-identification.helpers.ts:160-172).
 * The frame check drops empty path entries before it compares depths
 * (extension-core `isCurrentCalc`, bundled in
 * react-components/workflows/static-4.24.3/workflows.js).
 */
import {
  changedIn4x,
  clientRelease4x,
  HIDDEN_FRAMES_FROM,
} from "@apty/agent-core";
import type {
  FrameRead4x,
  IgnoreChain4x,
} from "../probes/frame-elements-4x.js";
import { type Rec, records, text } from "./pack-kit.js";
import type { ElementOnPage, PageFacts4x } from "./page-facts-4x.js";

export interface FramePlace4x {
  /** 0 for the top page. */
  depth: number;
  sameOriginAsTop: boolean;
}

/** Whether the page's player looks in a frame at all, and why not. */
export interface FrameReach4x {
  reach: "reachable" | "unreachable" | "unknown";
  why?: string;
  /** Decided from the published lists, which leave out part of what the Client is built from (ADM4-01): a candidate, not a certainty. */
  inferred?: true;
  fix?: string;
}

export type ElementWhere4x =
  | { kind: "unprobed" }
  /** No frame path: the top page's answer, and a frame that has the element when the top page does not. */
  | { kind: "top"; state: ElementOnPage; inFrame?: FramePlace4x }
  /** The best of the frames the path leads to: the player finds the element if any of their players does. */
  | {
      kind: "frame";
      state: ElementOnPage;
      place: FramePlace4x;
      zeroSize: boolean;
      snippet: boolean;
      reach: FrameReach4x;
    }
  /**
   * No frame on the page is the one the path leads to. `silent`: a
   * document above a frame at that depth did not answer; `no-depth`: the
   * page has no frame that deep; `no-match`: frames that deep exist but
   * none passes the path's selectors.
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
    return records(frames).flatMap((f) => text(f.attachIn) ?? []);
  }
  const path = text(rec.iFramePath) ?? text(rec.IFramePath);
  return path ? path.split(",").filter(Boolean) : [];
}

const isFound = (state: ElementOnPage | undefined) =>
  state === "present" || state === "not_visible";

const placeOf = (frame: FrameRead4x): FramePlace4x => ({
  depth: frame.depth,
  sameOriginAsTop: frame.sameOriginAsTop,
});

const NOT_BUILT =
  "The installed Client runs only in the addresses its Admin build lists (application URLs and Cross Origin IFrame URLs; downloads.service.ts:98-119, 280-281), and no published one covers this cross-origin frame. The files leave out root and pre-production URLs and other applications' iframe lists";

const BUILD_UNREAD =
  "The installed Client runs only in the addresses its Admin build lists, and the files do not say whether this cross-origin frame's is one";

const INJECTED_FRAMES =
  "The injected 4.x player loads itself into a child frame through the frame's document, which a cross-origin frame does not give it (injected.helpers.ts:51-63, 128-168, 244-258)";

const SCRIPTLESS =
  "The Extension's content script does not ask for about:blank, srcdoc, data: or blob: documents (manifests/manifest.json:23-31, no match_about_blank), so no Extension player runs in this frame";

const IGNORED_ID =
  "The frame's id is one the player ignores (pm_view_content, apty-ignore-element; constants.ts:94-95), so the player in it never starts (services.bootstrap.ts:27-36, isolation.helpers.ts:215-223)";

const INJECTED_IGNORED =
  "The injected player skips a frame that carries an id it ignores, and every frame inside one (injected.helpers.ts:220-258)";

const INJECTED_HIDDEN =
  "The injected player skips a frame that is display:none or visibility:hidden, and every frame inside one (injected.helpers.ts:220-258)";

const INJECTED_NO_BOX = `From Client ${HIDDEN_FRAMES_FROM} the injected player skips a frame that takes no space on the page, and every frame inside one`;

const INJECTED_HIDDEN_UNKNOWN = `Which hidden frames the injected player skips depends on the Client version: before ${HIDDEN_FRAMES_FROM} those that are display:none or visibility:hidden, from ${HIDDEN_FRAMES_FROM} those that take no space. This frame is one of the two, and the version is not known or was not checked for this`;

const INJECTED_RTE =
  "The injected player does not load into rich-text editor frames: class cke_wysiwyg_frame or a src with hcmUI/afr/blank.html (injected.helpers.ts:66-101)";

const INJECTED_SHADOW =
  "The frame sits in a shadow root, where the injected player looks for frames only when the application's shadow DOM support is on (element-helpers.ts:486-510)";

const INJECTED_SILENT =
  "A document above the frame did not answer the Agent, so whether the injected player skips the frame is not known";

const SNIPPET =
  "The frame's own page loads the Apty snippet, so a player of its own may look there";

const reachable: FrameReach4x = { reach: "reachable" };

function extensionReach(frame: FrameRead4x): FrameReach4x {
  if (frame.scriptless) return { reach: "unreachable", why: SCRIPTLESS };
  if (frame.owner?.ignoredId && frame.sameOriginAsParent) {
    return { reach: "unreachable", why: IGNORED_ID };
  }
  if (frame.sameOriginAsTop || frame.built?.covered) return reachable;
  return frame.built
    ? {
        reach: "unreachable",
        why: NOT_BUILT,
        inferred: true,
        fix: frame.built.fix,
      }
    : { reach: "unknown", why: BUILD_UNREAD };
}

/** The hidden-frame rule of the player running here; undefined when it skips nothing. */
function hiddenSkip(
  frame: FrameRead4x,
  release: string | undefined,
): FrameReach4x | undefined {
  const hidden = frame.owner?.hidden === true || frame.hiddenAbove === true;
  const noBox = frame.owner?.noBox === true || frame.noBoxAbove === true;
  const change = changedIn4x(release, HIDDEN_FRAMES_FROM);
  const skipped = (why: string): FrameReach4x => ({
    reach: "unreachable",
    why,
  });
  if (change === "before" || (hidden && noBox && change === "unknown")) {
    return hidden ? skipped(INJECTED_HIDDEN) : undefined;
  }
  if (change === "after") return noBox ? skipped(INJECTED_NO_BOX) : undefined;
  return hidden || noBox
    ? { reach: "unknown", why: INJECTED_HIDDEN_UNKNOWN }
    : undefined;
}

function injectedReach(
  frame: FrameRead4x,
  release: string | undefined,
): FrameReach4x {
  const own = frame.snippet === true;
  const skipped = (why: string): FrameReach4x =>
    own ? { reach: "unknown", why: SNIPPET } : { reach: "unreachable", why };
  if (!frame.sameOriginAsTop || frame.crossOriginAbove) {
    return skipped(INJECTED_FRAMES);
  }
  const owner = frame.owner;
  if (frame.skippedAbove === "ignored" || owner?.ignoredId) {
    return skipped(INJECTED_IGNORED);
  }
  const hidden = hiddenSkip(frame, release);
  if (hidden) return own ? { reach: "unknown", why: SNIPPET } : hidden;
  if (owner?.rte) return skipped(INJECTED_RTE);
  if (own) return reachable;
  if (!owner || frame.skippedAbove === null) {
    return { reach: "unknown", why: INJECTED_SILENT };
  }
  if (owner.inShadow || frame.skippedAbove === "shadow") {
    return { reach: "unknown", why: INJECTED_SHADOW };
  }
  return reachable;
}

/**
 * Whether the page's player looks in a frame. The Extension player runs
 * in every frame its content script is injected into; the injected one
 * reaches a child frame only through the DOM of the frames above it.
 * @internal
 */
export function frameReach4x(
  frame: FrameRead4x,
  mode: PageFacts4x["mode"],
  release?: string,
): FrameReach4x {
  if (mode === "extension") return extensionReach(frame);
  if (mode === "injected") return injectedReach(frame, release);
  const ext = extensionReach(frame);
  const inj = injectedReach(frame, release);
  if (ext.reach === "reachable" && inj.reach === "reachable") return ext;
  const why = [
    ext.why ?? "The Extension player runs in this frame",
    inj.why ?? "the injected player reaches this frame",
  ].join("; ");
  return ext.reach === "unreachable" && inj.reach === "unreachable"
    ? { reach: "unreachable", why, ...(ext.inferred ? { inferred: true } : {}) }
    : { reach: "unknown", why: `${why}. The player's mode was not read` };
}

const STATE_RANK: Record<ElementOnPage, number> = {
  present: 3,
  not_visible: 2,
  unknown: 1,
  absent: 0,
};
const REACH_RANK = { reachable: 3, unknown: 2, unreachable: 1 } as const;

/** ADM4-03: the step element's ignore chain where the player looks for it: the top page, or the frame its path leads to. */
export function chainOf4x(
  page: PageFacts4x,
  id: string,
  path: readonly string[],
): IgnoreChain4x | undefined {
  if (path.length === 0) return page.chains?.[id];
  return page.frames?.find(
    (f) => f.depth === path.length && f.onPath?.[id] === true && f.chains?.[id],
  )?.chains?.[id];
}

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
  const deep = frames.filter((f) => f.depth === path.length);
  const silent = deep.filter((f) => f.onPath?.[id] == null).length;
  const targets = deep
    .filter((f) => f.onPath?.[id] === true)
    .map((f) => {
      const state: ElementOnPage = f.answered
        ? (f.elements?.[id] ?? "unknown")
        : "unknown";
      const reach = frameReach4x(
        f,
        page.mode,
        clientRelease4x(page.snippet?.clientVersion),
      );
      const zeroSize = f.zeroSize === true;
      const score = zeroSize
        ? STATE_RANK[state]
        : REACH_RANK[reach.reach] * 10 + STATE_RANK[state];
      return { f, state, reach, zeroSize, score };
    });
  const best = targets.reduce<(typeof targets)[number] | undefined>(
    (a, b) => (a && a.score >= b.score ? a : b),
    undefined,
  );
  if (best && !(best.zeroSize && silent > 0)) {
    const others = `${silent} other frame${silent === 1 ? "" : "s"} that deep did not answer the Agent and may be the step's frame`;
    return {
      kind: "frame",
      state: best.state === "absent" && silent > 0 ? "unknown" : best.state,
      place: placeOf(best.f),
      zeroSize: best.zeroSize,
      snippet: best.f.snippet === true,
      reach:
        best.reach.reach === "unreachable" && silent > 0
          ? { reach: "unknown", why: `${best.reach.why}; ${others}` }
          : best.reach,
    };
  }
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
 * Whether an item's CSS or XPath element is where the player looks for it.
 * `sure` only for XPath, the player's own `document.evaluate` lookup: it
 * selects CSS with its closed library (AUDIT-CORRECTIONS D6.3), and a frame
 * path whose frame fails its selectors now may pass them later.
 */
export interface Presence4x {
  at: "here" | "missing" | "open";
  sure: boolean;
}

const OPEN: Presence4x = { at: "open", sure: false };

export function presence4x(
  page: PageFacts4x,
  rec: Rec,
  id: string,
  path: readonly string[] = framePath4x(rec),
): Presence4x {
  const type = Number(rec.elementIdentificationType);
  if (type !== 3 && type !== 4) return OPEN;
  const xpath = type === 4;
  const located = elementWhere4x(page, id, path);
  switch (located.kind) {
    case "unprobed":
      return OPEN;
    case "top":
    case "frame":
      if (located.kind === "frame" && located.zeroSize) return OPEN;
      if (isFound(located.state)) {
        // Only a player running in that frame reports the element (F4-87).
        return located.kind === "frame" && located.reach.reach !== "reachable"
          ? OPEN
          : { at: "here", sure: xpath };
      }
      return located.state === "absent" &&
        !(located.kind === "top" && located.inFrame)
        ? { at: "missing", sure: xpath }
        : OPEN;
    case "no-frame":
      if (located.elsewhere || located.why === "silent") return OPEN;
      return { at: "missing", sure: xpath && located.why === "no-depth" };
  }
}
