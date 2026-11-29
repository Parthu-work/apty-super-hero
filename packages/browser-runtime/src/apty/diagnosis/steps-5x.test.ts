import { describe, expect, it } from "vitest";
import { orderGap, stepsGroup5x } from "./steps-5x.js";
import type { ClientEvidence, LoadedFile } from "./types.js";

const WORKFLOW = { id: "wf-1", sourceId: "src-1" };
const step = (order: number, extra: Record<string, unknown> = {}) => ({
  id: `s${order}`,
  order,
  stepType: "FLOATING",
  ...extra,
});
const withSteps = (
  json: unknown,
  over: Partial<LoadedFile> = {},
): ClientEvidence => ({
  connection: { ok: true },
  observedNames: [],
  files: {
    "workflow-src-1.json": {
      name: "workflow-src-1.json",
      status: Array.isArray(json) && json.length === 0 ? "empty" : "ok",
      json,
      ...over,
    },
  },
});

describe("orderGap", () => {
  it("finds where the run ends early", () => {
    expect(orderGap([step(1), step(2), step(4)])).toEqual({
      endsAfter: 2,
      next: 4,
      orders: [1, 2, 4],
    });
    expect(orderGap([step(2), step(1), step(3)])).toBeUndefined();
    expect(orderGap([step(1), step(1), step(2)])).toBeUndefined();
    expect(orderGap([step(2), step(3)])).toBeUndefined();
  });
});

describe("stepsGroup5x", () => {
  it("names the gap as the cause", () => {
    const group = stepsGroup5x(
      withSteps([step(1), step(2), step(4), step(5)]),
      WORKFLOW,
      "Create a lead",
    );
    expect(group.causes.map((c) => c.ruleId)).toEqual(["ST5-01"]);
    expect(group.causes[0]?.summary).toBe(
      'The steps of "Create a lead" go 1, 2, 4, 5, so the run ends after step 2: the player looks for step 3 only.',
    );
    expect(group.gates.find((g) => g.id === "start-step")).toMatchObject({
      status: "pass",
      reason: "startStepFirst",
    });
  });

  it("finds no start step when there is no step 1 and no entry point", () => {
    const group = stepsGroup5x(withSteps([step(2), step(3)]), WORKFLOW, "W");
    expect(group.causes.map((c) => c.ruleId)).toEqual(["LC5-01"]);
  });

  it("leaves the start to the page when only entry points start it", () => {
    const group = stepsGroup5x(
      withSteps([
        step(2, { stepType: "ATTACHED", enableEntryPoint: true }),
        step(3),
      ]),
      WORKFLOW,
      "W",
    );
    expect(group.causes).toEqual([]);
    expect(group.gates.find((g) => g.id === "start-step")).toMatchObject({
      status: "unknown",
      reason: "startStepEntry",
    });
  });

  it("says an empty steps file opens nothing, an unread one is open, and a rejected one is WP4's", () => {
    expect(
      stepsGroup5x(withSteps([]), WORKFLOW, "W").causes.map((c) => c.ruleId),
    ).toEqual(["ST5-02"]);
    const unread = stepsGroup5x(
      { connection: { ok: true }, observedNames: [], files: {} },
      WORKFLOW,
      "W",
    );
    expect(unread.gates).toMatchObject([
      { id: "steps", status: "unknown", reason: "stepsUnread" },
    ]);
    expect(
      stepsGroup5x(
        withSteps([], {
          status: "ok",
          wholeFileRejected: { field: "order", reason: "below 0" } as never,
        }),
        WORKFLOW,
        "W",
      ),
    ).toEqual({ gates: [], causes: [] });
  });
});
