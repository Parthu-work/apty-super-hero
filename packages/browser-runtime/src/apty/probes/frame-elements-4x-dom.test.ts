// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { frameElements4xInPage } from "./frame-elements-4x";

/** `chrome.runtime.getFrameId` joins a frame element to the frame it hosts; here, by its `data-fid`. */
beforeEach(() => {
  (globalThis as { chrome?: unknown }).chrome = {
    runtime: {
      getFrameId: (el: Element) =>
        Number((el as HTMLElement).dataset.fid ?? -1),
    },
  };
});

afterEach(() => {
  document.body.innerHTML = "";
  delete (globalThis as { chrome?: unknown }).chrome;
});

const step = (framePath?: string[]) => ({
  id: "s",
  type: 3 as const,
  selector: "#absent",
  ...(framePath ? { framePath } : {}),
});

const ownedAt = (framePath: string[], depth = 0) =>
  frameElements4xInPage([step(framePath)], depth, false).owned.s;

describe("frameElements4xInPage: each level of the player's frame check, decided in the parent", () => {
  it("lists the frames this document holds that pass the level's selector, including cross-origin ones", () => {
    document.body.innerHTML =
      '<iframe id="app" data-fid="5"></iframe><iframe class="x" data-fid="6"></iframe><div id="app2"></div>';
    expect(ownedAt(["#app"])).toEqual([5]);
    expect(ownedAt(["iframe"])).toEqual([5, 6]);
    expect(ownedAt([".x", "#inner"])).toEqual([6]);
    expect(ownedAt(["#app2"])).toEqual([]);
    expect(ownedAt(["[bad"])).toEqual([]);
    expect(ownedAt(["#outer", "#app"], 1)).toEqual([5]);
    expect(frameElements4xInPage([step()], 0, false).owned).toEqual({});
    expect(frameElements4xInPage([step(["#app"])], 1, false).owned).toEqual({});
  });

  it("looks in open shadow roots, as the player's lookup does, but not in closed ones", () => {
    const open = document.createElement("div");
    const closed = document.createElement("div");
    document.body.append(open, closed);
    open.attachShadow({ mode: "open" }).innerHTML =
      '<iframe name="embedded" data-fid="7"></iframe>';
    closed.attachShadow({ mode: "closed" }).innerHTML =
      '<iframe name="embedded" data-fid="8"></iframe>';
    expect(ownedAt(['iframe[name="embedded"]'])).toEqual([7]);
    const read = frameElements4xInPage([step(["iframe"])], 0, false);
    expect(read.frames["7"]?.inShadow).toBe(true);
    expect(read.frames["8"]).toBeUndefined();
  });

  it("marks a level it cannot join to a frame id instead of reading it as no match", () => {
    document.body.innerHTML = '<iframe id="app"></iframe>';
    const read = frameElements4xInPage([step(["#app"])], 0, false);
    expect(read.owned).toEqual({ s: [] });
    expect(read.unjoined).toEqual({ s: true });
  });

  it("reads each frame element the way the player skips it", () => {
    // jsdom lays nothing out, so every frame but the sized one takes no space.
    document.body.innerHTML = [
      '<iframe id="letznav-frame-script" data-fid="1" style="display:none"></iframe>',
      '<iframe id="apty-ignore-element" data-fid="2"></iframe>',
      '<iframe class="cke_wysiwyg_frame" data-fid="3"></iframe>',
      '<iframe src="/hcmUI/afr/blank.html" data-fid="4"></iframe>',
      '<iframe style="visibility:hidden" data-fid="5"></iframe>',
      '<iframe data-fid="6"></iframe>',
    ].join("");
    Object.defineProperty(
      document.querySelector('[data-fid="6"]'),
      "offsetWidth",
      { value: 300 },
    );
    const { frames } = frameElements4xInPage([step(["#x"])], 0, false);
    const plain = {
      apty: false,
      ignoredId: false,
      rte: false,
      hidden: false,
      noBox: true,
      inShadow: false,
    };
    expect(frames).toEqual({
      1: { ...plain, apty: true, hidden: true },
      2: { ...plain, ignoredId: true },
      3: { ...plain, rte: true },
      4: { ...plain, rte: true },
      5: { ...plain, hidden: true },
      6: { ...plain, noBox: false },
    });
  });

  it("reads elements only in a child frame, and reports the snippet", () => {
    document.body.innerHTML = '<script id="letznav-script"></script>';
    const steps = [step(), { id: "bad", type: 4 as const, selector: "//[" }];
    expect(frameElements4xInPage(steps, 1, true)).toMatchObject({
      elements: { s: "absent", bad: "unknown" },
      snippet: true,
    });
    expect(frameElements4xInPage(steps, 0, false).elements).toEqual({});
  });
});

describe("frameElements4xInPage: the ignore chain of a found element (ADM4-03)", () => {
  it("reads tag, id and class up to the top of the element's root, and only when asked", () => {
    document.body.innerHTML =
      '<main id="m" class="app"><div class="row"><button id="go" class="btn">Go</button></div></main>';
    const go = { id: "go", type: 3 as const, selector: "#go" };
    const read = frameElements4xInPage([go], 1, true, true);
    expect(read.chains?.go?.elements).toEqual([
      { tag: "button", id: "go", className: "btn" },
      { tag: "div", id: "", className: "row" },
      { tag: "main", id: "m", className: "app" },
      { tag: "body", id: "", className: "" },
      { tag: "html", id: "", className: "" },
    ]);
    expect(frameElements4xInPage([go], 1, true).chains).toBeUndefined();
  });

  it("reads an SVG element's class as none, as the player's string check does", () => {
    document.body.innerHTML = '<svg class="icon"><rect id="top"></rect></svg>';
    const read = frameElements4xInPage(
      [{ id: "t", type: 3 as const, selector: "#top" }],
      1,
      true,
      true,
    );
    expect(read.chains?.t?.elements[1]).toEqual({
      tag: "svg",
      id: "",
      className: "",
    });
  });
});
