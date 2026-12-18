import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockExecuteScript = vi.fn();
const mockGetAllFrames = vi.fn();

(globalThis as { chrome?: unknown }).chrome = {
  scripting: { executeScript: mockExecuteScript },
  webNavigation: { getAllFrames: mockGetAllFrames },
};

import { frameElements4xOnTab } from "./frame-elements-4x";

const STEPS = [
  { id: "s", type: 4 as const, selector: "//a", framePath: ["#f"] },
];
const answer = {
  zeroSize: false,
  snippet: false,
  elements: { s: "present" },
  onPath: { s: true },
};

const frame = (
  frameId: number,
  parentFrameId: number,
  url: string,
  errorOccurred = false,
) => ({ frameId, parentFrameId, url, errorOccurred });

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

  it("asks each child frame, gives about:blank frames their parent's origin and leaves extension frames out", async () => {
    mockGetAllFrames.mockResolvedValue([
      frame(0, -1, "https://app.example.test/home"),
      frame(1, 0, "https://app.example.test/embedded"),
      frame(2, 0, "https://other.example.test/"),
      frame(3, 2, "about:blank"),
      frame(4, 0, "about:blank"),
      frame(
        5,
        0,
        "chrome-extension://abcdefghijklmnopabcdefghijklmnop/ui.html",
      ),
      frame(6, 0, "https://broken.example.test/", true),
    ]);
    mockExecuteScript.mockImplementation(
      async ({ target }: { target: { frameIds: number[] } }) => {
        if (target.frameIds[0] === 2) throw new Error("Cannot access contents");
        return [{ frameId: target.frameIds[0], result: answer }];
      },
    );
    const frames = await frameElements4xOnTab(7, STEPS);
    expect(
      frames?.map((f) => [f.depth, f.sameOriginAsTop, f.answered]),
    ).toEqual([
      [1, true, true],
      [1, false, false],
      [1, true, true],
      [1, false, false],
      [2, false, true],
    ]);
    expect(frames?.[0]).toMatchObject(answer);
    expect(mockExecuteScript).toHaveBeenCalledWith(
      expect.objectContaining({
        target: { tabId: 7, frameIds: [1] },
        args: [STEPS],
      }),
    );
    expect(mockExecuteScript).toHaveBeenCalledTimes(4);
  });

  it("counts a frame that does not answer in time as silent", async () => {
    vi.useFakeTimers();
    mockGetAllFrames.mockResolvedValue([
      frame(0, -1, "https://app.example.test/"),
      frame(1, 0, "https://app.example.test/slow"),
    ]);
    mockExecuteScript.mockReturnValue(new Promise(() => undefined));
    const pending = frameElements4xOnTab(1, STEPS);
    await vi.advanceTimersByTimeAsync(3000);
    expect(await pending).toEqual([
      { depth: 1, sameOriginAsTop: true, answered: false },
    ]);
  });
});
