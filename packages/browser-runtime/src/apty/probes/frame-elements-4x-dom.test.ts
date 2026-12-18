// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { frameElements4xInPage } from "./frame-elements-4x";

/** Makes this document a frame of `parent`, held by `holder` (null when the parent is cross-origin). */
function asFrameOf(holder: Element | null) {
  const parent = {} as Window & { parent: unknown };
  parent.parent = parent;
  vi.spyOn(window, "parent", "get").mockReturnValue(parent);
  vi.spyOn(window, "frameElement", "get").mockReturnValue(holder);
}

const step = (framePath?: string[]) => ({
  id: "s",
  type: 3 as const,
  selector: "#absent",
  ...(framePath ? { framePath } : {}),
});

afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

describe("frameElements4xInPage: the player's frame check (IFrameService.isCurrent)", () => {
  it("leads a one-level path here only when the parent's lookup includes this frame", () => {
    document.body.innerHTML =
      '<iframe id="app"></iframe><iframe class="x"></iframe>';
    asFrameOf(document.getElementById("app"));
    expect(frameElements4xInPage([step(["#app"])]).onPath).toEqual({ s: true });
    expect(frameElements4xInPage([step(["iframe"])]).onPath).toEqual({
      s: true,
    });
    expect(frameElements4xInPage([step([".x"])]).onPath).toEqual({ s: false });
    expect(frameElements4xInPage([step(["#app", "#inner"])]).onPath).toEqual({
      s: false,
    });
    expect(frameElements4xInPage([step(["[bad"])]).onPath).toEqual({
      s: false,
    });
    expect(frameElements4xInPage([step()]).onPath).toEqual({});
  });

  it("matches a frame held in a shadow root against that root", () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = '<iframe name="embedded"></iframe>';
    asFrameOf(root.querySelector("iframe"));
    expect(
      frameElements4xInPage([step(['iframe[name="embedded"]'])]).onPath,
    ).toEqual({ s: true });
  });

  it("cannot tell behind a cross-origin parent", () => {
    asFrameOf(null);
    expect(frameElements4xInPage([step(["#app"])]).onPath).toEqual({ s: null });
  });

  it("never matches a path from the top page, and reports the snippet and lookups", () => {
    document.body.innerHTML = '<script id="letznav-script"></script>';
    const read = frameElements4xInPage([
      step(["#app"]),
      { id: "bad", type: 4, selector: "//[" },
    ]);
    expect(read.onPath).toEqual({ s: false });
    expect(read.elements).toEqual({ s: "absent", bad: "unknown" });
    expect(read.snippet).toBe(true);
  });
});
