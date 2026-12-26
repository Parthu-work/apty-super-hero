import { describe, expect, it } from "vitest";
import type { FrameRead4x } from "../probes/frame-elements-4x";
import { elementWhere4x, framePath4x, frameReach4x } from "./element-frames-4x";
import type { PageFacts4x } from "./page-facts-4x";

const owner = {
  ignoredId: false,
  rte: false,
  hidden: false,
  noBox: false,
  inShadow: false,
};

const frame = (over: Partial<FrameRead4x>): FrameRead4x => ({
  depth: 1,
  sameOriginAsTop: true,
  answered: true,
  scriptless: false,
  owner,
  sameOriginAsParent: true,
  crossOriginAbove: false,
  skippedAbove: false,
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
    expect(
      framePath4x({
        elementIdentificationType: 3,
        frames: [{ attachIn: "#x" }],
      }),
    ).toEqual([]);
  });

  it("drops empty entries, as the player's frame check does before it compares depths", () => {
    expect(
      framePath4x({ element: { frames: [{ attachIn: "#outer" }, {}] } }),
    ).toEqual(["#outer"]);
    expect(framePath4x({ frames: [{}] })).toEqual([]);
    expect(
      framePath4x({ elementIdentificationType: 4, iFramePath: "iframe#a," }),
    ).toEqual(["iframe#a"]);
  });
});

describe("elementWhere4x", () => {
  const page = (
    frames: FrameRead4x[],
    mode?: PageFacts4x["mode"],
    top = "absent" as const,
  ): PageFacts4x => ({
    elements: { s: top },
    frames,
    ...(mode ? { mode } : {}),
  });

  it("is unprobed for an item the top read did not answer", () => {
    expect(elementWhere4x(page([]), "other", [])).toEqual({ kind: "unprobed" });
  });

  it("counts a frame that deep whose path could not be joined as silent, not as a frame without it", () => {
    const where = elementWhere4x(page([frame({ onPath: { s: null } })]), "s", [
      "#f",
    ]);
    expect(where).toMatchObject({ kind: "no-frame", why: "silent", silent: 1 });
  });

  it("finds the step if any frame the path leads to has the element", () => {
    const empty = frame({ elements: { s: "absent" }, onPath: { s: true } });
    const full = frame({
      sameOriginAsTop: false,
      elements: { s: "not_visible" },
      onPath: { s: true },
      built: { covered: true },
    });
    expect(
      elementWhere4x(page([empty, full], "extension"), "s", ["iframe"]),
    ).toMatchObject({
      kind: "frame",
      state: "not_visible",
      place: { depth: 1, sameOriginAsTop: false },
      reach: { reach: "reachable" },
    });
  });

  it("prefers a frame the player runs in over one it skips or one with no size", () => {
    const skipped = frame({
      elements: { s: "present" },
      onPath: { s: true },
      owner: { ...owner, rte: true },
    });
    const idle = frame({
      elements: { s: "present" },
      onPath: { s: true },
      zeroSize: true,
    });
    const live = frame({ elements: { s: "absent" }, onPath: { s: true } });
    expect(
      elementWhere4x(page([skipped, idle, live], "injected"), "s", ["#f"]),
    ).toMatchObject({
      state: "absent",
      zeroSize: false,
      reach: { reach: "reachable" },
    });
  });

  it("does not fail on the matching frame while another frame that deep could not be checked", () => {
    const target = frame({ elements: { s: "absent" }, onPath: { s: true } });
    const open = frame({ answered: false, onPath: { s: null } });
    expect(elementWhere4x(page([target, open]), "s", ["#f"])).toMatchObject({
      kind: "frame",
      state: "unknown",
    });
    const idle = frame({ zeroSize: true, onPath: { s: true } });
    expect(elementWhere4x(page([idle, open]), "s", ["#f"])).toMatchObject({
      kind: "no-frame",
      why: "silent",
    });
    const unreachable = frame({
      sameOriginAsTop: false,
      elements: { s: "present" },
      onPath: { s: true },
    });
    expect(
      elementWhere4x(page([unreachable, open], "injected"), "s", ["#f"]),
    ).toMatchObject({ reach: { reach: "unknown" } });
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

  it("names a match off the path as elsewhere when frames that deep fail the selectors", () => {
    const decoy = frame({ elements: { s: "present" }, onPath: { s: false } });
    expect(elementWhere4x(page([decoy]), "s", ["#f"])).toEqual({
      kind: "no-frame",
      why: "no-match",
      levels: 1,
      silent: 0,
      elsewhere: { depth: 1, sameOriginAsTop: true },
    });
  });
});

describe("frameReach4x", () => {
  it("reaches cross-origin frames only with the Extension, and about: documents only with the injected player", () => {
    const cross = frame({ sameOriginAsTop: false, sameOriginAsParent: false });
    // downloads.service.ts:182-183, 280-281: the Admin build replaces <all_urls> with the tenant's list.
    expect(frameReach4x(cross, "extension").reach).toBe("unknown");
    expect(
      frameReach4x({ ...cross, built: { covered: true } }, "extension").reach,
    ).toBe("reachable");
    expect(
      frameReach4x(
        { ...cross, built: { covered: false, fix: "add it" } },
        "extension",
      ),
    ).toMatchObject({ reach: "unreachable", inferred: true, fix: "add it" });
    expect(frameReach4x(cross, "injected").reach).toBe("unreachable");
    expect(frameReach4x({ ...cross, snippet: true }, "injected").reach).toBe(
      "unknown",
    );
    const blank = frame({ scriptless: true });
    expect(frameReach4x(blank, "extension")).toMatchObject({
      reach: "unreachable",
      why: expect.stringContaining("match_about_blank"),
    });
    expect(frameReach4x(blank, "injected").reach).toBe("reachable");
    expect(frameReach4x(blank, undefined).reach).toBe("unknown");
    expect(frameReach4x(frame({}), undefined).reach).toBe("reachable");
  });

  it("skips the frames the injected player skips, and frames below a cross-origin or hidden one", () => {
    const injected = (over: Partial<FrameRead4x>) =>
      frameReach4x(frame(over), "injected");
    expect(injected({ owner: { ...owner, rte: true } })).toMatchObject({
      reach: "unreachable",
      why: expect.stringContaining("cke_wysiwyg_frame"),
    });
    expect(injected({ skippedAbove: "ignored" }).reach).toBe("unreachable");
    expect(injected({ crossOriginAbove: true }).reach).toBe("unreachable");
    expect(injected({ owner: { ...owner, inShadow: true } }).reach).toBe(
      "unknown",
    );
    expect(injected({ owner: null }).reach).toBe("unknown");
    expect(injected({ skippedAbove: null }).reach).toBe("unknown");
  });

  it.each([
    ["4.29.4", "unreachable", "reachable", "unreachable"],
    ["4.29.6", "reachable", "unreachable", "unreachable"],
    ["4.29.17", "reachable", "unreachable", "unreachable"],
    ["4.30.0", "unknown", "unknown", "unreachable"],
    [undefined, "unknown", "unknown", "unreachable"],
  ])("on Client %s: a frame with visibility:hidden is %s, one with no size %s, one with both %s", (release, hidden, noBox, both) => {
    const reach = (over: Partial<FrameRead4x>) =>
      frameReach4x(frame(over), "injected", release).reach;
    expect(reach({ owner: { ...owner, hidden: true } })).toBe(hidden);
    expect(reach({ hiddenAbove: true })).toBe(hidden);
    expect(reach({ owner: { ...owner, noBox: true } })).toBe(noBox);
    expect(reach({ noBoxAbove: true })).toBe(noBox);
    expect(reach({ owner: { ...owner, hidden: true, noBox: true } })).toBe(
      both,
    );
  });

  it("does not start a player in a frame whose id it ignores, in either mode", () => {
    const ignored = frame({ owner: { ...owner, ignoredId: true } });
    expect(frameReach4x(ignored, "extension").reach).toBe("unreachable");
    expect(frameReach4x(ignored, "injected").reach).toBe("unreachable");
    expect(frameReach4x(ignored, undefined).reach).toBe("unreachable");
    expect(
      frameReach4x({ ...ignored, sameOriginAsParent: false }, "extension")
        .reach,
    ).toBe("reachable");
  });
});
