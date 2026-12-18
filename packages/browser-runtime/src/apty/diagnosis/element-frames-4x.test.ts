import { describe, expect, it } from "vitest";
import type { FrameRead4x } from "../probes/frame-elements-4x";
import { elementWhere4x, framePath4x, frameReach4x } from "./element-frames-4x";
import type { PageFacts4x } from "./page-facts-4x";

const frame = (over: Partial<FrameRead4x>): FrameRead4x => ({
  depth: 1,
  sameOriginAsTop: true,
  answered: true,
  elements: {},
  onPath: {},
  ...over,
});

describe("framePath4x: the player's frame path (element-identification.helpers.ts:160-172)", () => {
  it("splits a CSS or XPath item's iFramePath on commas and reads element selection from its frames", () => {
    expect(
      framePath4x({
        elementIdentificationType: 4,
        iFramePath: "iframe#a,iframe.b",
      }),
    ).toEqual(["iframe#a", "iframe.b"]);
    expect(
      framePath4x({ elementIdentificationType: 3, IFramePath: "#f" }),
    ).toEqual(["#f"]);
    expect(framePath4x({ elementIdentificationType: 3 })).toEqual([]);
    // A tooltip keeps its frames on `element` (getToolIFramePath); a frame with no attachIn is an empty level.
    expect(
      framePath4x({ element: { frames: [{ attachIn: "#outer" }, {}] } }),
    ).toEqual(["#outer", ""]);
    expect(
      framePath4x({
        elementIdentificationType: 3,
        frames: [{ attachIn: "#x" }],
      }),
    ).toEqual([]);
  });
});

describe("elementWhere4x", () => {
  const page = (
    frames: FrameRead4x[],
    top = "absent" as const,
  ): PageFacts4x => ({
    elements: { s: top },
    frames,
  });

  it("is unprobed for an item the top read did not answer", () => {
    expect(elementWhere4x(page([]), "other", [])).toEqual({ kind: "unprobed" });
  });

  it("counts a frame that deep that never got the item as silent, not as a frame without it", () => {
    const where = elementWhere4x(page([frame({ onPath: {} })]), "s", ["#f"]);
    expect(where).toMatchObject({ kind: "no-frame", why: "silent", silent: 1 });
  });

  it("does not call an element 'elsewhere' when it is in a frame whose path could not be checked", () => {
    const hidden = frame({
      depth: 2,
      elements: { s: "present" },
      onPath: { s: null },
    });
    expect(elementWhere4x(page([hidden]), "s", ["#f"])).toEqual({
      kind: "no-frame",
      why: "no-depth",
      levels: 1,
      silent: 0,
    });
  });

  it("takes the frame the path leads to over a match elsewhere", () => {
    const decoy = frame({ elements: { s: "present" }, onPath: { s: false } });
    const target = frame({
      depth: 1,
      sameOriginAsTop: false,
      elements: { s: "not_visible" },
      onPath: { s: true },
    });
    expect(elementWhere4x(page([decoy, target]), "s", ["#f"])).toEqual({
      kind: "frame",
      state: "not_visible",
      place: { depth: 1, sameOriginAsTop: false },
      zeroSize: false,
      snippet: false,
    });
  });
});

describe("frameReach4x", () => {
  const inFrame = (sameOriginAsTop: boolean, snippet = false) =>
    ({
      kind: "frame",
      state: "present",
      place: { depth: 1, sameOriginAsTop },
      zeroSize: false,
      snippet,
    }) as const;

  it("reaches same-origin frames in any mode and cross-origin ones only with the Extension", () => {
    expect(frameReach4x(inFrame(true), "injected")).toBe("reachable");
    expect(frameReach4x(inFrame(false), "extension")).toBe("reachable");
    expect(frameReach4x(inFrame(false), "injected")).toBe("unreachable");
    expect(frameReach4x(inFrame(false, true), "injected")).toBe("unknown");
    expect(frameReach4x(inFrame(false), undefined)).toBe("unknown");
  });
});
