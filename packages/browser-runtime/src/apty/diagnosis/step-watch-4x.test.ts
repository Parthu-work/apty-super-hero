import { describe, expect, it, vi } from "vitest";
import type { Page4xRequest } from "../probes/page-4x.js";
import type { PageFacts4x } from "./page-facts-4x.js";
import {
  stepTimingFinding4x,
  withStepWatch4x,
  workflowWait4x,
} from "./step-watch-4x.js";
import type { ClientEvidence } from "./types.js";

const evidence = (
  steps: unknown[],
  customConfig: Record<string, unknown> = {},
): ClientEvidence => ({
  connection: { ok: true },
  observedNames: [],
  files: {
    "flow-7.json": { name: "flow-7.json", status: "ok", json: steps },
    "app-data.json": {
      name: "app-data.json",
      status: "ok",
      json: { config: { customConfig } },
    },
  },
});

const css = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  elementIdentificationType: 3,
  ...extra,
});

const request: Page4xRequest = {
  steps: [
    { id: "a", type: 3, selector: "#a" },
    { id: "b", type: 3, selector: "#b" },
  ],
};

const facts = (elements: PageFacts4x["elements"]): PageFacts4x => ({
  url: "https://app.example.com/",
  elements,
});

/** The step's element is missing for the first `missingReads` page reads, then present. */
const reader = (id: string, missingReads: number) => {
  let reads = 0;
  return vi.fn(async (r: Page4xRequest) =>
    facts(
      Object.fromEntries(
        r.steps.map((s) => [
          s.id,
          s.id === id && reads++ < missingReads ? "absent" : "present",
        ]),
      ),
    ),
  );
};

const clock = { sleep: async () => {}, now: () => 0 };
const outcomes = () => undefined;

describe("workflowWait4x", () => {
  it("reads customConfig.workflowWaitTime, and 15 s when it is unset or 0", () => {
    expect(workflowWait4x(evidence([], { workflowWaitTime: 30 }))).toBe(30);
    expect(workflowWait4x(evidence([], { workflowWaitTime: 0 }))).toBe(15);
    expect(workflowWait4x(evidence([]))).toBe(15);
  });
});

describe("withStepWatch4x", () => {
  const input = (
    ev: ClientEvidence,
    read: (r: Page4xRequest) => Promise<PageFacts4x>,
    step?: number,
  ) => ({ evidence: ev, flowId: "7", step, request, read, outcomes });

  it("looks only for the named step's element and records when it appeared", async () => {
    const read = reader("b", 5);
    const page = await withStepWatch4x(
      facts({ a: "present", b: "absent" }),
      input(evidence([css("a"), css("b")], { workflowWaitTime: 4 }), read, 2),
      clock,
    );
    expect(page.stepWatch).toEqual({
      stepId: "b",
      watchedMs: 6000,
      waitMs: 4000,
      foundAfterMs: 6000,
    });
    expect(read.mock.calls[0]?.[0].steps.map((s) => s.id)).toEqual(["b"]);
    expect(read).toHaveBeenLastCalledWith(request);
    expect(page.elements?.b).toBe("present");
  });

  it("watches the start step when none is named, and states how long when it never appears", async () => {
    const read = reader("a", Number.POSITIVE_INFINITY);
    const first = facts({ a: "absent", b: "absent" });
    const page = await withStepWatch4x(
      first,
      input(evidence([css("a"), css("b")]), read),
      clock,
    );
    expect(page.stepWatch).toEqual({
      stepId: "a",
      watchedMs: 15000,
      waitMs: 15000,
    });
    expect(page.elements).toBe(first.elements);
  });

  it("waits an optional step's timeout plus 1 s", async () => {
    const page = await withStepWatch4x(
      facts({ a: "absent", b: "present" }),
      input(
        evidence([css("a", { optional: true, optionalTimeOut: 3 }), css("b")]),
        reader("a", 1),
        1,
      ),
      clock,
    );
    expect(page.stepWatch).toMatchObject({ waitMs: 4000, foundAfterMs: 2000 });
  });

  it("leaves the page alone when the element is there, unread, or not probed", async () => {
    const read = vi.fn();
    const ev = evidence([
      css("a"),
      css("b"),
      { id: "c", stepType: "Floating" },
    ]);
    const present = facts({ a: "present", b: "present" });
    expect(await withStepWatch4x(present, input(ev, read, 1), clock)).toBe(
      present,
    );
    const unread = facts({ a: "unknown" });
    expect(await withStepWatch4x(unread, input(ev, read, 1), clock)).toBe(
      unread,
    );
    const floating = facts({ a: "absent" });
    expect(await withStepWatch4x(floating, input(ev, read, 3), clock)).toBe(
      floating,
    );
    expect(read).not.toHaveBeenCalled();
  });
});

describe("stepTimingFinding4x", () => {
  const watched = (watch: PageFacts4x["stepWatch"]) => ({
    ...facts({}),
    stepWatch: watch,
  });
  const end = "the step is required, so the WorkFlow Error modal shows";

  it("fails an element that appeared after the wait, naming what the player did", () => {
    const finding = stepTimingFinding4x(
      watched({
        stepId: "b",
        watchedMs: 9000,
        waitMs: 8000,
        foundAfterMs: 9000,
      }),
      { id: "b" },
      "Step 2",
      end,
    );
    expect(finding).toMatchObject({
      ruleId: "FL4-F4-92",
      status: "fail",
      label: "Step 2's element appeared after the player's 8 s wait",
      reason: `Step 2's element appeared 9 s after the Agent's first look, but the player gives up after 8 s: ${end}.`,
    });
    expect(finding?.fix).toContain("workflowWaitTime");
  });

  it("says an optional step with no timeout is skipped as soon as its element is missing", () => {
    const finding = stepTimingFinding4x(
      watched({ stepId: "b", watchedMs: 2000, waitMs: 0, foundAfterMs: 2000 }),
      { id: "b", optional: true },
      "Step 2",
      "the step is optional, so the player skips it",
    );
    expect(finding).toMatchObject({
      status: "fail",
      label: "Step 2's element appeared after the player had skipped it",
    });
    expect(finding?.fix).toContain("optional timeout");
  });

  it("passes an element that appeared within the wait", () => {
    expect(
      stepTimingFinding4x(
        watched({
          stepId: "b",
          watchedMs: 3000,
          waitMs: 15000,
          foundAfterMs: 3000,
        }),
        { id: "b" },
        "Step 2",
        end,
      ),
    ).toMatchObject({ status: "pass" });
  });

  it("is info when watched past the wait and unknown when not, if the element never appeared", () => {
    const never = (waitMs: number) =>
      stepTimingFinding4x(
        watched({ stepId: "b", watchedMs: 15000, waitMs }),
        { id: "b" },
        "Step 2",
        end,
      );
    expect(never(15000)).toMatchObject({
      status: "info",
      label: "Step 2's element did not appear in the 15 s the Agent watched",
    });
    expect(never(30000)?.status).toBe("unknown");
  });

  it("is absent for any other step", () => {
    expect(
      stepTimingFinding4x(
        watched({ stepId: "b", watchedMs: 1, waitMs: 1 }),
        { id: "a" },
        "Step 1",
        end,
      ),
    ).toBeUndefined();
  });
});
