import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockExecuteScript = vi.fn();
const mockGetAllFrames = vi.fn();

(globalThis as { chrome?: unknown }).chrome = {
  scripting: { executeScript: mockExecuteScript },
  webNavigation: { getAllFrames: mockGetAllFrames },
};

import { elementWhere4x } from "../diagnosis/element-frames-4x";
import {
  type FrameElements4x,
  frameElements4xOnTab,
} from "./frame-elements-4x";

const STEPS = [
  { id: "s", type: 4 as const, selector: "//a", framePath: ["#f"] },
];

const plain = {
  apty: false,
  ignoredId: false,
  rte: false,
  hidden: false,
  inShadow: false,
};

const read = (over: Partial<FrameElements4x> = {}): FrameElements4x => ({
  zeroSize: false,
  snippet: false,
  elements: {},
  owned: {},
  unjoined: {},
  frames: {},
  ...over,
});

const frame = (
  frameId: number,
  parentFrameId: number,
  url: string,
  errorOccurred = false,
) => ({ frameId, parentFrameId, url, errorOccurred });

/** Each frame answers with its entry in `reads`; a frame missing from it throws, as a frame the Agent cannot script does. */
function answering(reads: Record<number, FrameElements4x>) {
  mockExecuteScript.mockImplementation(
    async ({ target }: { target: { frameIds: number[] } }) => {
      const id = target.frameIds[0] ?? -1;
      const result = reads[id];
      if (!result) throw new Error("Cannot access contents of the page");
      return [{ frameId: id, result }];
    },
  );
}

beforeEach(() => {
  vi.resetAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("frameElements4xOnTab", () => {
  it("reads nothing with no items, or when the frame tree cannot be read", async () => {
    expect(await frameElements4xOnTab(1, [])).toBeUndefined();
    mockGetAllFrames.mockRejectedValue(new Error("tab closed"));
    expect(await frameElements4xOnTab(1, STEPS)).toBeUndefined();
    expect(mockExecuteScript).not.toHaveBeenCalled();
  });

  it("decides a cross-origin frame's path in its parent, even when the frame itself cannot be read", async () => {
    mockGetAllFrames.mockResolvedValue([
      frame(0, -1, "https://app.example.test/home"),
      frame(1, 0, "https://other.example.test/"),
      frame(2, 0, "https://app.example.test/side"),
    ]);
    answering({
      0: read({ owned: { s: [1] }, frames: { 1: plain, 2: plain } }),
      2: read({ elements: { s: "present" } }),
    });
    const frames = await frameElements4xOnTab(7, STEPS);
    expect(frames).toEqual([
      expect.objectContaining({
        depth: 1,
        sameOriginAsTop: false,
        sameOriginAsParent: false,
        answered: false,
        onPath: { s: true },
        owner: expect.objectContaining({ hidden: false }),
      }),
      expect.objectContaining({
        sameOriginAsTop: true,
        answered: true,
        onPath: { s: false },
      }),
    ]);
    expect(mockExecuteScript).toHaveBeenCalledWith(
      expect.objectContaining({
        target: { tabId: 7, frameIds: [0] },
        args: [STEPS, 0, false, false],
      }),
    );
    expect(mockExecuteScript).toHaveBeenCalledWith(
      expect.objectContaining({
        target: { tabId: 7, frameIds: [2] },
        args: [STEPS, 1, true, false],
      }),
    );

    // The probe's own output, fed to the frame decision: the step's frame is the cross-origin one.
    const page = (mode: "extension" | "injected") => ({
      mode,
      elements: { s: "absent" as const },
      ...(frames ? { frames } : {}),
    });
    expect(elementWhere4x(page("injected"), "s", ["#f"])).toMatchObject({
      kind: "frame",
      state: "unknown",
      place: { depth: 1, sameOriginAsTop: false },
      reach: { reach: "unreachable" },
    });
    // Whether the Client is built for the frame's URL is decided later, from the published lists.
    expect(elementWhere4x(page("extension"), "s", ["#f"])).toMatchObject({
      kind: "frame",
      reach: { reach: "unknown" },
    });
  });

  it("joins levels through every document above, and leaves a path open when one of them did not answer", async () => {
    const deep = [
      { id: "s", type: 3 as const, selector: "a", framePath: ["#a", "#b"] },
    ];
    mockGetAllFrames.mockResolvedValue([
      frame(0, -1, "https://app.example.test/"),
      frame(1, 0, "https://third.example.test/"),
      frame(2, 1, "https://app.example.test/inner"),
      frame(3, 0, "https://app.example.test/slow"),
      frame(4, 3, "https://app.example.test/inner2"),
      frame(5, 1, "https://app.example.test/other"),
    ]);
    answering({
      0: read({ owned: { s: [1, 3] }, frames: { 1: plain, 3: plain } }),
      1: read({ owned: { s: [2] }, frames: { 2: plain, 5: plain } }),
      2: read({ elements: { s: "present" } }),
      4: read({ elements: { s: "present" } }),
      5: read({ elements: { s: "absent" } }),
    });
    const frames = await frameElements4xOnTab(1, deep);
    const byDepth2 = frames?.filter((f) => f.depth === 2);
    expect(byDepth2?.map((f) => f.onPath?.s)).toEqual([true, null, false]);
    expect(
      byDepth2?.map((f) => [f.crossOriginAbove, f.skippedAbove, f.owner]),
    ).toEqual([
      [true, false, expect.objectContaining({ hidden: false })],
      [false, false, null],
      [true, false, expect.objectContaining({ hidden: false })],
    ]);
  });

  it("leaves out Apty's isolation frames and everything inside them, and extension frames", async () => {
    mockGetAllFrames.mockResolvedValue([
      frame(0, -1, "https://app.example.test/"),
      frame(1, 0, "about:blank"),
      frame(2, 1, "about:blank"),
      frame(
        3,
        0,
        "chrome-extension://abcdefghijklmnopabcdefghijklmnop/ui.html",
      ),
      frame(4, 0, "about:srcdoc"),
    ]);
    answering({
      0: read({
        owned: { s: [1, 4] },
        frames: { 1: { ...plain, apty: true, hidden: true }, 4: plain },
      }),
      1: read({ frames: { 2: plain } }),
      2: read(),
      4: read({ elements: { s: "present" } }),
    });
    const frames = await frameElements4xOnTab(1, STEPS);
    expect(frames).toHaveLength(1);
    expect(frames?.[0]).toMatchObject({
      sameOriginAsTop: true,
      scriptless: true,
      onPath: { s: true },
    });
    expect(mockExecuteScript).toHaveBeenCalledTimes(4);
  });

  it("does not read a frame as off the path when its parent could not join a matching frame element", async () => {
    mockGetAllFrames.mockResolvedValue([
      frame(0, -1, "https://app.example.test/"),
      frame(1, 0, "https://app.example.test/f"),
    ]);
    answering({
      0: read({ owned: { s: [] }, unjoined: { s: true } }),
      1: read(),
    });
    expect((await frameElements4xOnTab(1, STEPS))?.[0]).toMatchObject({
      onPath: { s: null },
      owner: null,
      skippedAbove: false,
    });
  });

  it("counts a frame that does not answer in time as not answering, and one that failed to load as unread", async () => {
    vi.useFakeTimers();
    mockGetAllFrames.mockResolvedValue([
      frame(0, -1, "https://app.example.test/"),
      frame(1, 0, "https://app.example.test/slow"),
      frame(2, 0, "https://app.example.test/broken", true),
    ]);
    mockExecuteScript.mockReturnValue(new Promise(() => undefined));
    const pending = frameElements4xOnTab(1, STEPS);
    await vi.advanceTimersByTimeAsync(3000);
    const frames = await pending;
    expect(frames?.map((f) => [f.answered, f.onPath?.s])).toEqual([
      [false, null],
      [false, null],
    ]);
    expect(mockExecuteScript).toHaveBeenCalledTimes(2);
  });
});
