import { describe, expect, it, vi } from "vitest";
import type {
  PageCapture,
  ProfileRun,
  RecordedPath,
} from "../dom-config/types";
import { driftBaseline } from "./drift";
import {
  keepableClickPath,
  keepableRecordedPath,
  keepableStartUrl,
} from "./keepable";
import { sweepStatesFor } from "./states";
import { reachState, type SweepDeps } from "./sweep";

const SHELL = "https://erp.test/infor/shell.html";
const DOM_PATH =
  "html:nth-of-type(1) > body:nth-of-type(1) > div:nth-of-type(2)";

function recorded(overrides: Partial<RecordedPath> = {}): RecordedPath {
  return {
    startUrl: `${SHELL}?session=7781234&program=home`,
    startFingerprint: "Home",
    salt: "rec-salt",
    typed: false,
    steps: [
      {
        frameKey: "top",
        domPath: DOM_PATH,
        targetId: "t-menu",
        action: "click",
        fingerprint: "Orders list",
      },
      {
        frameKey: "mainContent",
        domPath: `${DOM_PATH} > span:nth-of-type(1)`,
        targetId: "t-row",
        action: "dblclick",
        fingerprint: "Order detail",
      },
    ],
    ...overrides,
  };
}

function page(extra: Partial<PageCapture> = {}): PageCapture {
  const run = { meta: { stateFingerprint: "Order detail" } } as ProfileRun;
  return {
    pageId: "detail",
    label: "Order detail",
    runs: [run],
    origin: "manual",
    ...extra,
  };
}

const stateOf = (extra: Partial<PageCapture>) =>
  sweepStatesFor({ pages: [page(extra)] })[0]!;

describe("sweep states of pages reached by a recorded path", () => {
  it("replays the recorded clicks, in preference to a URL that shows another state", () => {
    const state = stateOf({ freshUrl: SHELL, recordedPath: recorded() });
    expect(state).toMatchObject({
      url: null,
      fingerprint: "Order detail",
      origin: "manual",
      clickPath: {
        startUrl: `${SHELL}?session=7781234&program=home`,
        recorded: true,
        steps: [
          { targetId: "t-menu", action: "click", recorded: true },
          { targetId: "t-row", action: "dblclick", recorded: true },
        ],
      },
    });
    expect(state.blocked).toBeUndefined();
  });

  it("blocks a path that needed typing, clicked a destructive-looking control, or lost its start", () => {
    const [first, second] = recorded().steps;
    expect(stateOf({ recordedPath: recorded({ typed: true }) }).blocked).toBe(
      "path-needs-typing",
    );
    expect(
      stateOf({
        recordedPath: recorded({
          steps: [first!, { ...second!, unsafe: true }],
        }),
      }).blocked,
    ).toBe("path-unsafe-step");
    expect(
      stateOf({ recordedPath: recorded({ startUrl: null }) }).blocked,
    ).toBe("path-start-unknown");
  });

  it("falls back on the page's URL when its recorded path is blocked", () => {
    const state = stateOf({
      freshUrl: SHELL,
      recordedPath: recorded({ typed: true }),
    });
    expect(state).toMatchObject({ url: SHELL, fingerprint: "Order detail" });
    expect(state.blocked).toBeUndefined();
  });
});

function fakeDeps(fingerprints: string[]): SweepDeps & {
  visited: string[];
  clicked: string[];
} {
  const visited: string[] = [];
  const clicked: string[] = [];
  let at = 0;
  return {
    visited,
    clicked,
    visit: async (state) => {
      visited.push(state.url ?? "");
    },
    frames: async () => [{ frameId: 0, frameKey: "top" }],
    click: async (step) => {
      clicked.push(`${step.targetId}:${step.action ?? "click"}`);
      return { clicked: true };
    },
    fingerprint: async () => fingerprints[at++] ?? null,
    send: vi.fn(),
  };
}

describe("reaching a state by a recorded path", () => {
  it("does not visit a blocked state", async () => {
    const deps = fakeDeps([]);
    const outcome = await reachState(
      deps,
      stateOf({ recordedPath: recorded({ typed: true }) }),
    );
    expect(outcome).toEqual({ ok: false, reason: "path-needs-typing" });
    expect(deps.visited).toEqual([]);
  });

  it("replays each step with its action and confirms every arrival", async () => {
    const deps = fakeDeps(["Home", "Orders list", "Order detail"]);
    const outcome = await reachState(
      deps,
      stateOf({ recordedPath: recorded() }),
    );
    expect(outcome).toEqual({ ok: true });
    expect(deps.visited).toEqual([`${SHELL}?session=7781234&program=home`]);
    expect(deps.clicked).toEqual(["t-menu:click", "t-row:dblclick"]);
  });

  it("does not confirm an arrival the recording left unconfirmed, but still the page at the end", async () => {
    const [first, second] = recorded().steps;
    const state = stateOf({
      recordedPath: recorded({
        steps: [
          { ...first!, fingerprint: "" },
          { ...second!, fingerprint: "" },
        ],
      }),
    });
    const deps = fakeDeps(["Home", "Order detail"]);
    expect(await reachState(deps, state)).toEqual({ ok: true });
    expect(deps.clicked).toEqual(["t-menu:click", "t-row:dblclick"]);
    expect(await reachState(fakeDeps(["Home", "Orders list"]), state)).toEqual({
      ok: false,
      reason: "state-not-confirmed",
    });
  });

  it("checks the captured state when the SE moved on after the last click", async () => {
    const steps = recorded().steps.slice(0, 1);
    const state = stateOf({ recordedPath: recorded({ steps }) });
    const confirmed = await reachState(
      fakeDeps(["Home", "Orders list", "Order detail"]),
      state,
    );
    expect(confirmed).toEqual({ ok: true });
    const elsewhere = await reachState(
      fakeDeps(["Home", "Orders list", "Orders list"]),
      state,
    );
    expect(elsewhere).toEqual({ ok: false, reason: "state-not-confirmed" });
  });
});

describe("keeping recorded paths", () => {
  it("keeps only the start's origin and path", () => {
    expect(keepableStartUrl(`${SHELL}?session=7781234#frag`)).toBe(SHELL);
    expect(
      keepableStartUrl("https://erp.test/patients/1234567/chart?x=1"),
    ).toBeNull();
    expect(keepableStartUrl("not a url")).toBeNull();
    expect(keepableRecordedPath(recorded())).toEqual({
      ...recorded(),
      startUrl: SHELL,
    });
    expect(
      keepableRecordedPath(
        recorded({ startUrl: "https://erp.test/patients/1234567" }),
      )?.startUrl,
    ).toBeNull();
  });

  it("keeps nothing of a path whose frame key may not be kept", () => {
    const [first] = recorded().steps;
    const path = recorded({
      steps: [{ ...first!, frameKey: "Patient 1234567 chart" }],
    });
    expect(keepableRecordedPath(path)).toBeNull();
    expect(keepableRecordedPath(undefined)).toBeNull();
  });

  it("gives drift the recorded path with its start cut, while a crawled path with a query is dropped", () => {
    const { clickPath } = stateOf({ recordedPath: recorded() });
    expect(keepableClickPath(clickPath)?.startUrl).toBe(SHELL);
    expect(
      keepableClickPath({ ...clickPath!, recorded: undefined }),
    ).toBeNull();
    const baseline = driftBaseline(
      [],
      [stateOf({ recordedPath: recorded() })],
      "s1",
    );
    expect(baseline.states[0]).toMatchObject({
      url: null,
      clickPath: { startUrl: SHELL, recorded: true },
    });
  });
});
