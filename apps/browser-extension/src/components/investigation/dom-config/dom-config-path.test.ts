import type {
  DomConfigPathRecordingOptions,
  DomConfigRecordingView,
} from "@apty/browser-runtime/apty/dom-config/index";
import { memoryRecords } from "@apty/browser-runtime/storage/memory-records-test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockCaptureCurrentState = vi.hoisted(() => vi.fn());

vi.mock(
  "@apty/browser-runtime/apty/dom-config/index",
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import("@apty/browser-runtime/apty/dom-config/index")
    >()),
    captureCurrentState: mockCaptureCurrentState,
  }),
);

import { createCaptureKeeper, type KeptCapture } from "./capture-keeper";
import { createDomConfigStore } from "./dom-config-store";
import { CAPTURE, ORIGIN, TAB_ID } from "./dom-config-test-fixtures";

const START = "https://erp.test/shell.html?session=7781234";

function recordingView(steps = 1, typed = false): DomConfigRecordingView {
  return {
    path: {
      startUrl: START,
      startFingerprint: "Home",
      salt: "rec",
      typed,
      steps: Array.from({ length: steps }, (_, i) => ({
        frameKey: "top",
        domPath: `html:nth-of-type(1) > body:nth-of-type(1) > div:nth-of-type(${i + 1})`,
        targetId: `t${i}`,
        action: "click" as const,
        fingerprint: `S${i}`,
      })),
    },
    steps: Array.from({ length: steps }, (_, i) => ({
      label: `Order ${i}`,
      action: "click" as const,
      unsafe: false,
      frameNotKept: false,
    })),
    lost: 0,
  };
}

function fakeRecorder() {
  let options: DomConfigPathRecordingOptions | null = null;
  let current = recordingView(0);
  const stop = vi.fn(async () => current);
  return {
    stop,
    advance(view: DomConfigRecordingView) {
      current = view;
      options?.onChange?.(view);
    },
    recordPath: vi.fn(async (given: DomConfigPathRecordingOptions) => {
      options = given;
      return { view: () => current, stop };
    }),
  };
}

const manualPage = {
  pageId: "Order detail",
  label: "Order detail",
  runs: CAPTURE.pages[0]!.runs.slice(0, 1),
  origin: "manual" as const,
};

function setup() {
  const records = memoryRecords();
  const recorder = fakeRecorder();
  const pathStart = vi.fn(async (): Promise<string | null> => `${START}&tab=2`);
  const store = createDomConfigStore({
    keeper: createCaptureKeeper({
      records,
      policy: async () => ({ kind: "none" }),
      salt: () => "keep",
    }),
    recordPath: recorder.recordPath,
    pathStart,
    salt: () => "rec",
  });
  return { store, records, recorder, pathStart };
}

const capturedPage = (store: ReturnType<typeof createDomConfigStore>) =>
  store.getState().capture?.pages.find((p) => p.pageId === "Order detail");

const input = {
  pageName: "Order detail",
  runLabel: "initial",
  probe: false,
} as const;

beforeEach(() => {
  mockCaptureCurrentState.mockReset().mockImplementation(async () => ({
    available: true,
    capture: { ...CAPTURE, pages: [...CAPTURE.pages, manualPage] },
    pageId: "Order detail",
    frames: [],
    warnings: [],
  }));
});

describe("recording a path to a page added by hand", () => {
  it("shows each click while recording, and blocks other work until it stops", async () => {
    const { store, recorder } = setup();
    expect(await store.startRecording(TAB_ID)).toBe("recording");
    expect(recorder.recordPath).toHaveBeenCalledWith(
      expect.objectContaining({ tabId: TAB_ID, salt: "rec" }),
    );
    recorder.advance(recordingView(2));
    expect(store.getState().pathRecording).toMatchObject({
      status: "recording",
      view: { steps: [{ label: "Order 0" }, { label: "Order 1" }] },
    });
    expect(await store.startRecording(TAB_ID)).toBe("busy");
    await store.stopRecording();
    expect(store.getState().pathRecording.status).toBe("stopped");
  });

  it("stops recording on Capture and attaches the path to the captured page", async () => {
    const { store, recorder } = setup();
    await store.startRecording(TAB_ID);
    recorder.advance(recordingView(2));
    expect(await store.captureCurrent(TAB_ID, input)).toBe("captured");
    expect(recorder.stop).toHaveBeenCalledTimes(1);
    expect(capturedPage(store)?.recordedPath).toEqual(recordingView(2).path);
    expect(store.getState().pathRecording.status).toBe("idle");
  });

  it("keeps the path on the device with its start cut to origin and path, and no labels", async () => {
    const { store, records, recorder } = setup();
    await store.startRecording(TAB_ID);
    recorder.advance(recordingView(1));
    await store.captureCurrent(TAB_ID, input);
    await vi.waitFor(async () =>
      expect(await records.get("held")).toBeDefined(),
    );
    const kept = (await records.get<KeptCapture>("held"))!;
    const page = kept.capture.pages.find((p) => p.pageId === "Order detail");
    expect(page?.recordedPath?.startUrl).toBe("https://erp.test/shell.html");
    expect(JSON.stringify(kept)).not.toContain("7781234");
    expect(JSON.stringify(kept)).not.toContain("Order 0");
    expect(capturedPage(store)?.recordedPath?.startUrl).toBe(START);
  });

  it("attaches nothing after Cancel, nor a path recorded on another tab", async () => {
    const { store, recorder } = setup();
    await store.startRecording(TAB_ID);
    recorder.advance(recordingView(1));
    await store.cancelRecording();
    expect(store.getState().pathRecording.status).toBe("idle");
    await store.captureCurrent(TAB_ID, input);
    expect(capturedPage(store)?.recordedPath).toBeUndefined();

    await store.startRecording(TAB_ID + 1);
    await store.stopRecording();
    await store.captureCurrent(TAB_ID, input);
    expect(capturedPage(store)?.recordedPath).toBeUndefined();
    expect(store.getState().pathRecording.status).toBe("stopped");
  });

  it("says why recording did not start", async () => {
    const { store, recorder } = setup();
    recorder.recordPath.mockRejectedValueOnce(new Error("screen unreadable"));
    expect(await store.startRecording(TAB_ID)).toBe("failed");
    expect(store.getState().pathRecording).toMatchObject({
      status: "idle",
      error: "screen unreadable",
    });
  });

  it("re-points the start only while the tab shows the recorded start, and removes a path", async () => {
    const { store, recorder, pathStart } = setup();
    await store.startRecording(TAB_ID);
    recorder.advance(recordingView(1));
    await store.captureCurrent(TAB_ID, input);

    expect(await store.setPathStart(TAB_ID, "Order detail")).toBe("set");
    expect(pathStart).toHaveBeenCalledWith(TAB_ID, "Home", []);
    expect(capturedPage(store)?.recordedPath?.startUrl).toBe(`${START}&tab=2`);

    pathStart.mockResolvedValueOnce(null);
    expect(await store.setPathStart(TAB_ID, "Order detail")).toBe("different");
    expect(await store.setPathStart(TAB_ID, `${ORIGIN}/home`)).toBe("busy");

    store.removePath("Order detail");
    expect(capturedPage(store)?.recordedPath).toBeUndefined();
    expect(capturedPage(store)?.runs).toHaveLength(1);
  });
});
