import { beforeEach, describe, expect, it, vi } from "vitest";

const mockExecuteScript = vi.fn();
const mockGetAllFrames = vi.fn();

(globalThis as { chrome?: unknown }).chrome = {
  scripting: { executeScript: mockExecuteScript },
  webNavigation: { getAllFrames: mockGetAllFrames },
};

import { type LookupResult, scriptLookupsOnTab } from "./script-lookups";

const frame = (frameId: number, parentFrameId: number, url: string) => ({
  frameId,
  parentFrameId,
  url,
  errorOccurred: false,
});

const found = (count: number, visible: boolean): LookupResult => ({
  state: "found",
  count,
  visible,
});

const answering = (reads: Record<number, LookupResult[]>) =>
  mockExecuteScript.mockImplementation(
    async ({ target }: { target: { frameIds: number[] } }) => {
      const id = target.frameIds[0] ?? -1;
      const result = reads[id];
      if (!result) throw new Error("Cannot access contents of the page");
      return [{ frameId: id, result }];
    },
  );

const REFS = [
  { how: "css" as const, value: "#lead" },
  { how: "css" as const, value: "tr[" },
];

beforeEach(() => {
  vi.resetAllMocks();
});

describe("scriptLookupsOnTab (SCR-08)", () => {
  it("adds each lookup's matches in the child frames, and counts the frames that did not answer", async () => {
    mockGetAllFrames.mockResolvedValue([
      frame(0, -1, "https://app.example.test/"),
      frame(1, 0, "https://app.example.test/form"),
      frame(2, 0, "https://other.example.test/"),
      frame(3, 1, "https://app.example.test/inner"),
      frame(4, 0, "chrome-extension://abc/panel.html"),
    ]);
    answering({
      0: [found(0, false), { state: "invalid" }],
      1: [found(1, false), { state: "invalid" }],
      3: [found(2, true), { state: "invalid" }],
    });
    const out = await scriptLookupsOnTab(7, REFS);
    expect(out).toEqual({
      "css\u0000#lead": {
        state: "found",
        count: 0,
        visible: false,
        inFrames: {
          count: 3,
          visible: true,
          visibleSameOrigin: true,
          unread: 1,
        },
      },
      "css\u0000tr[": { state: "invalid" },
    });
    expect(
      mockExecuteScript.mock.calls.map(
        ([call]) =>
          (call as { target: { frameIds: number[] } }).target.frameIds,
      ),
    ).not.toContainEqual([4]);
  });

  it("R1-m11: says whether a visible match is in a frame of the page's own origin", async () => {
    mockGetAllFrames.mockResolvedValue([
      frame(0, -1, "https://app.example.test/"),
      frame(2, 0, "https://other.example.test/"),
    ]);
    answering({
      0: [found(0, false), { state: "invalid" }],
      2: [found(1, true), { state: "invalid" }],
    });
    const out = await scriptLookupsOnTab(7, REFS);
    expect(out?.["css\u0000#lead"]).toMatchObject({
      inFrames: { visible: true, visibleSameOrigin: false },
    });
  });

  it("R2 nit R1-m11: an about: frame has its parent's origin, not always the page's", async () => {
    mockGetAllFrames.mockResolvedValue([
      frame(0, -1, "https://app.example.test/"),
      frame(2, 0, "https://other.example.test/"),
      frame(5, 2, "about:blank"),
      frame(6, 0, "about:srcdoc"),
    ]);
    answering({
      0: [found(0, false), { state: "invalid" }],
      2: [found(0, false), { state: "invalid" }],
      5: [found(1, true), { state: "invalid" }],
    });
    expect(
      (await scriptLookupsOnTab(7, REFS))?.["css\u0000#lead"],
    ).toMatchObject({ inFrames: { visible: true, visibleSameOrigin: false } });
    answering({
      0: [found(0, false), { state: "invalid" }],
      6: [found(1, true), { state: "invalid" }],
    });
    expect(
      (await scriptLookupsOnTab(7, REFS))?.["css\u0000#lead"],
    ).toMatchObject({ inFrames: { visible: true, visibleSameOrigin: true } });
  });

  it("keeps the top frame's answer alone when the tab's frames cannot be listed, and gives nothing when the top frame does not answer", async () => {
    mockGetAllFrames.mockRejectedValue(new Error("No tab"));
    answering({ 0: [found(1, true), { state: "invalid" }] });
    expect(await scriptLookupsOnTab(7, REFS)).toEqual({
      "css\u0000#lead": found(1, true),
      "css\u0000tr[": { state: "invalid" },
    });
    mockGetAllFrames.mockResolvedValue([frame(0, -1, "https://a.test/")]);
    answering({});
    expect(await scriptLookupsOnTab(7, REFS)).toBeUndefined();
  });
});
