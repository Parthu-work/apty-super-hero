import { describe, expect, it } from "vitest";
import {
  createPathRecorder,
  PATH_RECORDED_EVENT,
  type PathEvent,
  type PathRecorderDeps,
  pathEventOf,
  type RecordedControlEvent,
} from "./record-path";

const START = {
  startUrl: "https://erp.test/shell.html?session=1",
  startFingerprint: "Home",
  salt: "salt",
};

function control(
  domPath: string,
  extra: Partial<RecordedControlEvent> = {},
): RecordedControlEvent {
  return {
    domPath,
    targetId: `id-${domPath}`,
    label: `Label ${domPath}`,
    looksDestructive: false,
    submitLike: false,
    ...extra,
  };
}

function deps(
  fingerprints: Array<string | null>,
  frames: Record<number, string | null> = { 0: "top" },
): PathRecorderDeps {
  let at = 0;
  return {
    frameKeyOf: async (frameId) => frames[frameId] ?? null,
    settle: async () => undefined,
    fingerprint: async () => fingerprints[at++] ?? null,
  };
}

const click = (domPath: string, extra = {}): PathEvent => ({
  kind: "click",
  control: control(domPath, extra),
});

describe("createPathRecorder", () => {
  it("records each click with the state it led to, and merges a double-click into its click", async () => {
    const recorder = createPathRecorder(
      START,
      deps(["Orders", "Order detail"]),
    );
    await recorder.receive(click("menu"), 0);
    // The double-click's first click comes just before it.
    void recorder.receive(click("row"), 0);
    await recorder.receive({ kind: "dblclick", control: control("row") }, 0);
    const view = recorder.view();
    expect(view.path).toEqual({
      ...START,
      typed: false,
      steps: [
        {
          frameKey: "top",
          domPath: "menu",
          targetId: "id-menu",
          action: "click",
          fingerprint: "Orders",
        },
        {
          frameKey: "top",
          domPath: "row",
          targetId: "id-row",
          action: "dblclick",
          fingerprint: "Order detail",
        },
      ],
    });
    expect(view.steps.map((s) => [s.label, s.action])).toEqual([
      ["Label menu", "click"],
      ["Label row", "dblclick"],
    ]);
    expect(JSON.stringify(view.path)).not.toContain("Label");
  });

  it("keeps a double-click on another control as its own step", async () => {
    const recorder = createPathRecorder(START, deps(["A", "B"]));
    await recorder.receive(click("menu"), 0);
    await recorder.receive({ kind: "dblclick", control: control("row") }, 0);
    expect(recorder.view().path.steps.map((s) => s.action)).toEqual([
      "click",
      "dblclick",
    ]);
  });

  it("marks typing, destructive-looking steps, and frames whose key is not kept", async () => {
    const recorder = createPathRecorder(
      START,
      deps(["A", "B"], { 0: "top", 7: "Patient 1234567 chart" }),
    );
    void recorder.receive({ kind: "typed" }, 0);
    void recorder.receive(click("delete", { looksDestructive: true }), 0);
    await recorder.receive(click("tab"), 7);
    const view = recorder.view();
    expect(view.path.typed).toBe(true);
    expect(view.path.steps[0]).toMatchObject({ unsafe: true });
    expect(view.path.steps[1]).not.toHaveProperty("unsafe");
    expect(view.steps.map((s) => [s.unsafe, s.frameNotKept])).toEqual([
      [true, false],
      [false, true],
    ]);
  });

  it("counts clicks whose frame or arrival could not be read", async () => {
    const recorder = createPathRecorder(START, {
      ...deps([null]),
      frameKeyOf: async (frameId) => {
        if (frameId === 9) throw new Error("gone");
        return frameId === 0 ? "top" : null;
      },
    });
    await recorder.receive(click("a"), 0);
    await recorder.receive(click("b"), 3);
    await recorder.receive(click("c"), 9);
    const view = recorder.view();
    expect(view.lost).toBe(3);
    expect(view.path.steps).toHaveLength(1);
    expect(view.path.steps[0]!.fingerprint).toBe("");
  });
});

describe("unconfirmed arrivals", () => {
  it("leaves a click's arrival unconfirmed when the SE clicks again before it settles", async () => {
    let release: () => void = () => undefined;
    const settled = new Promise<void>((resolve) => {
      release = resolve;
    });
    let reads = 0;
    const recorder = createPathRecorder(START, {
      frameKeyOf: async () => "top",
      settle: () => settled,
      fingerprint: async () => `read ${++reads}`,
    });
    const first = recorder.receive(click("menu"), 0);
    const second = recorder.receive(click("row"), 0);
    release();
    await Promise.all([first, second]);
    const { path, lost } = recorder.view();
    expect(path.steps.map((s) => s.fingerprint)).toEqual(["", "read 1"]);
    expect(lost).toBe(0);
  });
});

describe("pathEventOf", () => {
  const message = (event: unknown, salt = "salt") => ({
    request: PATH_RECORDED_EVENT,
    salt,
    event,
  });

  it("accepts this recording's well-formed reports only", () => {
    expect(pathEventOf(message({ kind: "typed" }), "salt")).toEqual({
      kind: "typed",
    });
    expect(pathEventOf(message(click("a")), "salt")).toEqual(click("a"));
    expect(pathEventOf(message(click("a"), "other"), "salt")).toBeNull();
    expect(
      pathEventOf({ ...message(click("a")), request: "other" }, "salt"),
    ).toBeNull();
    expect(
      pathEventOf(message({ kind: "click", control: { domPath: "" } }), "salt"),
    ).toBeNull();
    expect(pathEventOf(message({ kind: "scroll" }), "salt")).toBeNull();
    expect(pathEventOf(null, "salt")).toBeNull();
  });
});
