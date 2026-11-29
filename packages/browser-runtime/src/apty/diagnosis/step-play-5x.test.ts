import { describe, expect, it } from "vitest";
import {
  advanceText,
  splitTargetCauses,
  stepPlayGates,
  withStepPlay5x,
} from "./step-play-5x.js";
import type { ClientEvidence, DiagnosisResult } from "./types.js";

const WORKFLOW = {
  id: "wf-1",
  sourceId: "src-1",
  locales: [{ locale: "en", name: "Create a lead" }],
};
const evidence = (
  steps: unknown[],
  extra: Partial<ClientEvidence> = {},
): ClientEvidence => ({
  connection: { ok: true },
  observedNames: [],
  files: {
    "workflow.json": { name: "workflow.json", status: "ok", json: [WORKFLOW] },
    // The player asks for workflow-{sourceId}.json (workflow.mapper.ts:45).
    "workflow-src-1.json": {
      name: "workflow-src-1.json",
      status: "ok",
      json: steps,
    },
    "app-data.json": {
      name: "app-data.json",
      status: "ok",
      json: { config: { workflowAdvanceOnClickEventType: "mousedown" } },
    },
  },
  ...extra,
});

describe("the steps file the 5.x player reads", () => {
  const step = {
    id: "s1",
    sourceId: "s1",
    order: 1,
    stepType: "FLOATING",
    advanceOn: ["CLICK_NEXT"],
  };
  it("is named by the workflow's sourceId, never its raw id", () => {
    expect(stepPlayGates(evidence([step]), WORKFLOW, 1).length).toBeGreaterThan(
      0,
    );
    const byRawId: ClientEvidence = {
      connection: { ok: true },
      observedNames: [],
      files: {
        "workflow-wf-1.json": {
          name: "workflow-wf-1.json",
          status: "ok",
          json: [step],
        },
      },
    };
    expect(stepPlayGates(byRawId, WORKFLOW, 1)).toEqual([]);
  });
});

describe("advanceText", () => {
  it("names the event each advance-on value listens for, and reads an unknown one as Next", () => {
    expect(advanceText(["CLICK_ELEMENT"], undefined)).toBe(
      "a click on the element",
    );
    expect(advanceText(["CLICK_ELEMENT", "INPUT_ELEMENT"], "mousedown")).toBe(
      "a mousedown on the element or typing in the element",
    );
    expect(advanceText(["SWIPE"], undefined)).toBe("the Next button");
    expect(advanceText(undefined, undefined)).toBe("the Next button");
  });
});

describe("stepPlayGates", () => {
  it("says how long a step waits and what happens after, optional or not", () => {
    const optional = stepPlayGates(
      evidence([
        {
          order: 2,
          enableOptional: true,
          optionalTimeOut: 12,
          advanceOn: ["CLICK_NEXT"],
        },
      ]),
      WORKFLOW,
      2,
    );
    expect(optional[0]).toMatchObject({
      id: "step-timing",
      reason: "stepWaitOptional",
      params: { seconds: 12 },
    });
    const required = stepPlayGates(
      evidence([
        {
          order: 2,
          enableOptional: false,
          optionalTimeOut: 12,
          advanceOn: ["CLICK_ELEMENT"],
        },
      ]),
      WORKFLOW,
      2,
    );
    expect(required[0]).toMatchObject({
      reason: "stepWaitBroken",
      params: { seconds: 5 },
    });
    expect(required[1]?.detail).toBe(
      "Step 2 moves on with a mousedown on the element.",
    );
  });

  it("adds the frames and a split decided on the page, and always the unmeasured element conditions", () => {
    const gates = stepPlayGates(
      evidence(
        [
          {
            order: 3,
            advanceOn: ["CLICK_NEXT"],
            element: { iframePath: ["#outer", "#inner"] },
            splitStep: {
              ruleId: "r1",
              waitForSplit: 1,
              endWorkflow: true,
              stepId: "",
              flowId: "",
            },
          },
        ],
        {
          ruleEval: {
            pageUrl: "https://crm.example.com/",
            results: { r1: false },
            traces: {},
            names: { r1: "Is admin" },
          },
        },
      ),
      WORKFLOW,
      3,
    );
    expect(gates.map((g) => [g.id, g.status])).toEqual([
      ["step-timing", "info"],
      ["step-advance", "info"],
      ["step-frames", "unknown"],
      ["step-split", "info"],
      ["step-screen-token", "pass"],
      ["step-element-conditions", "unknown"],
    ]);
    expect(gates[3]?.detail).toMatch(
      /"Is admin", false on this page now: when it is true the workflow ends/,
    );
  });

  it("gives nothing for a step it cannot find", () => {
    expect(stepPlayGates(evidence([{ order: 1 }]), WORKFLOW, 4)).toEqual([]);
  });
});

describe("withStepPlay5x", () => {
  const base: DiagnosisResult = {
    packId: "element-not-found",
    cardPageId: "1",
    verifiedOn: "x",
    subject: { kind: "workflow", matched: [] },
    gates: [],
    verdict: { status: "candidates", headline: "Open", causes: [] },
    confidence: "unknown",
    files: [],
    notChecked: [],
  };

  it("adds the order gap as the cause and the named step's rows", () => {
    const result = withStepPlay5x(
      base,
      evidence([
        { order: 1 },
        { order: 2, advanceOn: ["CLICK_NEXT"] },
        { order: 4 },
      ]),
      "Create a lead",
      2,
    );
    expect(result.verdict).toMatchObject({
      status: "cause_found",
      causes: [{ ruleId: "ST5-01" }],
    });
    expect(result.gates.map((g) => g.id)).toEqual([
      "steps",
      "step-timing",
      "step-advance",
      "step-screen-token",
      "step-element-conditions",
    ]);
  });

  it("leaves a result alone without a workflow it can resolve", () => {
    expect(withStepPlay5x(base, evidence([]), undefined, 1)).toBe(base);
    expect(withStepPlay5x(base, evidence([]), "Unknown flow", 1)).toBe(base);
  });

  it("decides the screen token without running the customer's function", () => {
    const tokenOf = (screenToken?: string, fn?: string) =>
      stepPlayGates(
        {
          ...evidence([
            {
              order: 1,
              element: { selection: screenToken ? { screenToken } : {} },
            },
          ]),
          files: {
            ...evidence([
              {
                order: 1,
                element: { selection: screenToken ? { screenToken } : {} },
              },
            ]).files,
            "app-data.json": {
              name: "app-data.json",
              status: "ok",
              json: {
                config: { domConfig: fn ? { screenTokenFunction: fn } : {} },
              },
            },
          },
        },
        WORKFLOW,
        1,
      ).find((g) => g.id === "step-screen-token");
    expect(tokenOf()).toMatchObject({
      status: "pass",
      reason: "stepScreenUnguarded",
    });
    expect(tokenOf("t-1")).toMatchObject({ status: "pass" });
    expect(tokenOf("t-1", "return location.pathname")).toMatchObject({
      status: "unknown",
      reason: "stepScreenToken",
    });
  });

  it("names a split whose target the player cannot reach (W5-66, W5-67)", () => {
    const steps = (split: Record<string, unknown>) => [
      { order: 1, sourceId: "st-1" },
      {
        order: 2,
        sourceId: "st-2",
        stepType: "SPLIT",
        splitStep: { ruleId: "r", waitForSplit: 1, ...split },
      },
    ];
    const jump = splitTargetCauses(
      evidence(steps({ endWorkflow: false, flowId: "src-1", stepId: "gone" })),
      WORKFLOW,
      "W",
    );
    expect(jump.causes).toMatchObject([
      { ruleId: "ST5-09", params: { step: 2 } },
    ]);
    expect(
      splitTargetCauses(
        evidence(
          steps({ endWorkflow: false, flowId: "src-1", stepId: "st-1" }),
        ),
        WORKFLOW,
        "W",
      ).causes,
    ).toEqual([]);
    const handOff = splitTargetCauses(
      evidence(steps({ endWorkflow: false, flowId: "src-9", stepId: "x" })),
      WORKFLOW,
      "W",
    );
    expect(handOff.causes).toMatchObject([{ ruleId: "ST5-10" }]);
    expect(handOff.causes[0]?.summary).toMatch(/so the run stays on step 2/);
    expect(
      splitTargetCauses(
        evidence(steps({ endWorkflow: true, flowId: "", stepId: "" })),
        WORKFLOW,
        "W",
      ).causes,
    ).toEqual([]);
  });
});
