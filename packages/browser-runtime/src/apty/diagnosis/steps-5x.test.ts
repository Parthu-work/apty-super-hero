import { describe, expect, it } from "vitest";
import {
  orderGap,
  startStepCandidates5x,
  startStepOf,
  stepsGroup5x,
} from "./steps-5x.js";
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
        step(2, {
          stepType: "ATTACHED",
          enableEntryPoint: true,
          entryPointRuleId: "rule-undecided",
        }),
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

  it("says an empty steps file opens nothing, an unread one is open, and a rejected one names what the player rejects", () => {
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
      ).causes.map((c) => [c.ruleId, c.params.field]),
    ).toEqual([["SCH-02", "order"]]);
  });

  it("starts at the last entry point whose rule is true, else step 1, else nothing (W5-40)", () => {
    const entry = (order: number, ruleId?: string) =>
      step(order, {
        stepType: "ATTACHED",
        enableEntryPoint: true,
        ...(ruleId ? { entryPointRuleId: ruleId } : {}),
      });
    const ruled = (results: Record<string, boolean>): ClientEvidence => ({
      ...withSteps([entry(2, "r2"), entry(3, "r3"), step(4)]),
      ruleEval: {
        pageUrl: "https://crm.example.com/",
        results,
        traces: {},
        names: { r2: "On leads", r3: "On quotes" },
      },
    });
    expect(
      startStepOf(
        [entry(2, "r2"), entry(3, "r3")],
        ruled({ r2: true, r3: false }).ruleEval,
      ),
    ).toEqual({
      kind: "entry",
      order: 2,
      rule: "On leads",
      entries: 2,
    });
    expect(startStepOf([entry(2), step(1)], undefined)).toMatchObject({
      kind: "entry",
      order: 2,
    });
    expect(
      startStepOf([entry(2, "r2"), step(1)], ruled({ r2: false }).ruleEval),
    ).toEqual({
      kind: "first",
      entries: 1,
    });
    const none = stepsGroup5x(ruled({ r2: false, r3: false }), WORKFLOW, "W");
    expect(none.causes).toMatchObject([
      { ruleId: "LC5-01", params: { variant: "rulesFalse" } },
    ]);
    expect(none.causes[0]?.summary).toMatch(/none of its 2 entry points/);
  });

  it("counts an entry point's rule that rule.json does not hold as false (rule-engine-visibility-rule.service.ts:31-38)", () => {
    const evidence: ClientEvidence = {
      ...withSteps([
        step(1),
        step(2, {
          stepType: "ATTACHED",
          enableEntryPoint: true,
          entryPointRuleId: "gone",
        }),
      ]),
      ruleEval: {
        pageUrl: "https://crm.example.com/",
        results: { r2: true },
        traces: {},
        names: { r2: "On leads" },
      },
    };
    const start = stepsGroup5x(evidence, WORKFLOW, "W").gates.find(
      (g) => g.id === "start-step",
    );
    expect(start).toMatchObject({ status: "pass", reason: "startStepFirst" });
    expect(start?.evidence).toEqual([
      "rule gone is not in rule.json, so it is never true",
    ]);
    expect(
      startStepCandidates5x(evidence, WORKFLOW).map((s) => s.order),
    ).toEqual([1]);
  });
});

describe("a steps file the player cannot use", () => {
  it("was never published: nothing opens", () => {
    const { causes } = stepsGroup5x(
      withSteps(undefined, { status: "http_error", httpStatus: 404 }),
      WORKFLOW,
      "Create a lead",
    );
    expect(causes).toMatchObject([
      { ruleId: "ST5-02", params: { variant: "missing" } },
    ]);
  });

  it("is only unknown when it was refused or did not answer", () => {
    for (const over of [
      { status: "http_error", httpStatus: 403 },
      { status: "failed" },
    ] as const) {
      const group = stepsGroup5x(withSteps(undefined, over), WORKFLOW, "x");
      expect(group.causes).toEqual([]);
      expect(group.gates[0]?.status).toBe("unknown");
    }
  });

  it("was rejected whole: the step and the field are named", () => {
    const { causes } = stepsGroup5x(
      withSteps([step(1)], {
        wholeFileRejected: { index: 0, field: "order", reason: "not a number" },
      } as Partial<LoadedFile>),
      WORKFLOW,
      "Create a lead",
    );
    expect(causes.map((c) => c.ruleId)).toEqual(["SCH-02"]);
    expect(causes[0]?.summary).toContain("step 1 has order not a number");
  });
});
