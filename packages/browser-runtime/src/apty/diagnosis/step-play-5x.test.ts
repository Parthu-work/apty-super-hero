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
      json: {
        config: {
          widgetConfig: {
            workflow: { workflowAdvanceOnClickEventType: "mousedown" },
          },
        },
      },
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
      "a mouse press on the element or typing in the element",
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
    // Owner B8: with the player's release unknown, the 5.2.4 wait (8 s
    // with no workflowWaitTime) and the older 5 s are both named.
    expect(required[0]).toMatchObject({
      reason: "stepWaitBrokenByRelease",
      params: { seconds: 8, olderSeconds: 5 },
    });
    expect(required[1]?.detail).toBe(
      "Step 2 moves on with a mouse press on the element.",
    );
  });

  it("judges a Workflow wait time below 2 s or above 120 s on players that read it", async () => {
    const step = { order: 2, enableOptional: false, advanceOn: ["CLICK_NEXT"] };
    const run = (wait: number | null, release?: string) => {
      const files = evidence([step], release ? { playerRelease: release } : {});
      files.files["app-data.json"] = {
        name: "app-data.json",
        status: "ok",
        json: {
          config: { widgetConfig: { workflow: { workflowWaitTime: wait } } },
        },
      };
      return stepPlayGates(files, WORKFLOW, 2).filter(
        (g) => g.ruleId === "ST5-03",
      );
    };
    const range = (wait: number | null, release?: string) =>
      run(wait, release).find(
        (g) =>
          g.reason !== "stepWaitBroken" &&
          !g.reason.startsWith("stepWaitBrokenBy"),
      );
    expect(range(0, "5.3.0")).toMatchObject({
      status: "fail",
      reason: "stepWaitTooShort",
    });
    expect(range(0.5, "5.3.0")?.detail).toContain(
      "not on the page the moment it starts",
    );
    expect(range(0)).toMatchObject({
      status: "unknown",
      reason: "stepWaitTooShortByRelease",
    });
    expect(range(0, "5.2.0")).toBeUndefined();
    expect(range(600, "5.3.0")).toMatchObject({
      status: "info",
      reason: "stepWaitLong",
    });
    expect(range(15, "5.3.0")).toBeUndefined();
    expect(range(null, "5.3.0")).toBeUndefined();
    // R1-m1: the player waits the wait time minus 1 s, so 1 s is no wait either.
    expect(range(1, "5.3.0")).toMatchObject({
      status: "fail",
      reason: "stepWaitTooShort",
    });
    expect(range(1, "5.3.0")?.detail).toContain("effectively no wait");
    expect(range(2, "5.3.0")).toBeUndefined();
    // R2-m11: the info row counts the same tries the fail row models.
    const wording = (wait: number) =>
      run(wait, "5.3.0").find((g) => g.reason === "stepWaitBroken")?.detail;
    expect(wording(1)).toBe(
      'Step 2 is looked for at once only, with no wait; if its element is not found, it shows "Step broken", which clears as soon as the element appears.',
    );
    expect(wording(8)).toMatch(
      /^Step 2 is looked for at once, then every second for 7 s;/,
    );
    // R2-m10: maxAttempts = wait / 1000, tried while attempt <= maxAttempts.
    for (const wait of [1.5, 1.9]) {
      expect(range(wait, "5.3.0")).toMatchObject({
        status: "fail",
        reason: "stepWaitTooShort",
      });
    }
  });

  it("reads the click type from the widget's workflow settings, and a click when it is missing or unknown", () => {
    const step = {
      order: 2,
      enableOptional: false,
      advanceOn: ["CLICK_ELEMENT"],
    };
    const detail = (config: Record<string, unknown>) => {
      const files = evidence([step]);
      files.files["app-data.json"] = {
        name: "app-data.json",
        status: "ok",
        json: { config },
      };
      return stepPlayGates(files, WORKFLOW, 2).find(
        (g) => g.ruleId === "ST5-04",
      )?.detail;
    };
    expect(detail({ workflowAdvanceOnClickEventType: "mousedown" })).toBe(
      "Step 2 moves on with a click on the element.",
    );
    expect(
      detail({
        widgetConfig: {
          workflow: { workflowAdvanceOnClickEventType: "CLICK" },
        },
      }),
    ).toBe("Step 2 moves on with a click on the element.");
    expect(
      detail({
        widgetConfig: {
          workflow: { workflowAdvanceOnClickEventType: "mouseup" },
        },
      }),
    ).toBe("Step 2 moves on with a mouse release on the element.");
  });

  it("waits as the player's release does: workflowWaitTime (or 8 s) from 5.2.4, 5 s before (owner B8)", () => {
    const required = [
      { order: 2, enableOptional: false, advanceOn: ["CLICK_NEXT"] },
    ];
    const withWait = (wait: number | undefined, release?: string) =>
      stepPlayGates(
        {
          ...evidence(required, release ? { playerRelease: release } : {}),
          files: {
            ...evidence(required).files,
            "app-data.json": {
              name: "app-data.json",
              status: "ok",
              json: {
                config: {
                  widgetConfig: {
                    workflow:
                      wait === undefined ? {} : { workflowWaitTime: wait },
                  },
                },
              },
            },
          },
        },
        WORKFLOW,
        2,
      )[0];
    expect(withWait(20, "5.2.4")).toMatchObject({
      reason: "stepWaitBroken",
      params: { seconds: 20 },
    });
    expect(withWait(undefined, "5.3.0")).toMatchObject({
      reason: "stepWaitBroken",
      params: { seconds: 8 },
    });
    expect(withWait(20, "5.2.3")).toMatchObject({
      reason: "stepWaitBroken",
      params: { seconds: 5 },
    });
    expect(withWait(20)).toMatchObject({
      reason: "stepWaitBrokenByRelease",
      params: { seconds: 20, olderSeconds: 5 },
    });
    expect(withWait(20)?.detail).toContain("players from 5.2.4");
    expect(withWait(5)).toMatchObject({
      reason: "stepWaitBroken",
      params: { seconds: 5 },
    });
    const optional = stepPlayGates(
      evidence([{ order: 2, enableOptional: true, optionalTimeOut: 12 }], {
        playerRelease: "5.2.4",
      }),
      WORKFLOW,
      2,
    )[0];
    expect(optional).toMatchObject({ params: { seconds: 12 } });
    const optionalDefault = stepPlayGates(
      evidence([{ order: 2, enableOptional: true, optionalTimeOut: null }]),
      WORKFLOW,
      2,
    )[0];
    expect(optionalDefault).toMatchObject({
      reason: "stepWaitOptionalByRelease",
      params: { seconds: 8, olderSeconds: 5 },
    });
  });

  it("adds the frames and a split decided on the page, and always the element conditions", () => {
    const gates = stepPlayGates(
      evidence(
        [
          {
            order: 3,
            advanceOn: ["CLICK_NEXT"],
            element: { iframesPath: ["#outer", "#inner"] },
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
      ["step-element-conditions", "pass"],
    ]);
    expect(gates[3]?.detail).toMatch(
      /"Is admin", false on this page now: when it is true the workflow ends/,
    );
  });

  it("says how long a split checks its rule by player release: 5 tries before 5.2.5, the split's own wait (5 to 60 s) from it (apty-dap rc-5.2.5)", () => {
    const split = (waitForSplit: unknown, release?: string) =>
      stepPlayGates(
        evidence([{ order: 2, splitStep: { ruleId: "r1", waitForSplit } }], {
          ...(release ? { playerRelease: release } : {}),
          ruleEval: {
            pageUrl: "https://crm.example.com/",
            results: { r1: false },
            traces: {},
            names: { r1: "Is admin" },
          },
        }),
        WORKFLOW,
        2,
      ).find((g) => g.id === "step-split")?.detail;
    expect(split(12, "5.2.4")).toMatch(
      /tried 5 times, 1 s apart \(this player does not use the authored wait\)/,
    );
    expect(split(12, "5.2.5")).toMatch(
      /tried 12 times, 1 s apart \(the split's wait\)/,
    );
    expect(split(600, "5.2.5")).toMatch(/tried 60 times/);
    expect(split(2, "5.2.5")).toMatch(/tried 5 times, 1 s apart;/);
    expect(split(12)).toMatch(
      /tried 12 times, 1 s apart, on players from 5\.2\.5 .* and 5 times on older ones/,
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

  it("makes a Workflow wait time below 1 s the cause on a player that reads it", () => {
    const files = evidence(
      [{ order: 1 }, { order: 2, enableOptional: false }],
      {
        playerRelease: "5.3.0",
      },
    );
    files.files["app-data.json"] = {
      name: "app-data.json",
      status: "ok",
      json: { config: { widgetConfig: { workflow: { workflowWaitTime: 0 } } } },
    };
    const result = withStepPlay5x(base, files, "Create a lead", 2);
    expect(result.verdict.status).toBe("cause_found");
    expect(result.verdict.causes[0]).toMatchObject({
      ruleId: "ST5-03",
      evidence: [
        "app-data.json: config.widgetConfig.workflow.workflowWaitTime = 0",
      ],
    });
    expect(result.verdict.causes[0]?.fix).toBe(
      "In Admin > Application settings > Widget > Preferences, set “Workflow wait time (in seconds)” to how long a step should wait for its element, for example 5 to 60 s; it must be more than 1 s to wait at all, and new applications start at 15. Saving republishes the settings.",
    );
  });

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
              element: {
                identificationType: "ELEMENT_PICKER",
                ...(screenToken ? { screenToken } : {}),
              },
            },
          ]),
          files: {
            ...evidence([
              {
                order: 1,
                element: {
                  identificationType: "ELEMENT_PICKER",
                  ...(screenToken ? { screenToken } : {}),
                },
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

  it("ST5-08: a constant token function decides the screen, and only a picked or jQuery element's own token counts (element-identification.mapper.ts)", () => {
    const evidenceWith = (element: Rec, fn: string) => {
      const base = evidence([{ order: 1, element }]);
      return {
        ...base,
        files: {
          ...base.files,
          "app-data.json": {
            name: "app-data.json",
            status: "ok" as const,
            json: { config: { domConfig: { screenTokenFunction: fn } } },
          },
        },
      };
    };
    const picked = { identificationType: "ELEMENT_PICKER", screenToken: "t-1" };
    const screen = (element: Rec, fn: string) =>
      stepPlayGates(evidenceWith(element, fn), WORKFLOW, 1).find(
        (g) => g.id === "step-screen-token",
      );
    expect(screen(picked, "() => 't-1'")).toMatchObject({
      status: "pass",
      reason: "stepScreenConstantMatch",
    });
    expect(screen(picked, "function () { return 't-2'; }")).toMatchObject({
      status: "fail",
      reason: "stepScreenConstantOther",
    });
    expect(
      screen(
        { ...picked, identificationType: "JQUERY_SELECTION" },
        "() => 't-2'",
      )?.status,
    ).toBe("fail");
    expect(
      screen({ ...picked, identificationType: "CSS" }, "() => 't-2'"),
    ).toMatchObject({ status: "pass", reason: "stepScreenUnguarded" });
    expect(
      screen(
        {
          identificationType: "ELEMENT_PICKER",
          selection: { screenToken: "t-1" },
        },
        "() => 't-2'",
      )?.reason,
    ).toBe("stepScreenUnguarded");

    const result = withStepPlay5x(
      base,
      evidenceWith(picked, "() => 't-2'"),
      "Create a lead",
      1,
    );
    expect(result.verdict.causes.map((c) => c.ruleId)).toEqual(["ST5-08"]);
    expect(JSON.stringify(result)).not.toContain("t-2");
  });

  it("ST5-08: a redacted element token is never compared with a constant function's", () => {
    const base = evidence([
      {
        order: 1,
        element: {
          identificationType: "ELEMENT_PICKER",
          screenToken: "<REDACTED>",
        },
      },
    ]);
    const screen = stepPlayGates(
      {
        ...base,
        files: {
          ...base.files,
          "app-data.json": {
            name: "app-data.json",
            status: "ok",
            json: {
              config: { domConfig: { screenTokenFunction: "() => 't-2'" } },
            },
          },
        },
      },
      WORKFLOW,
      1,
    ).find((g) => g.id === "step-screen-token");
    expect(screen).toMatchObject({
      status: "unknown",
      reason: "stepScreenToken",
    });
  });

  it("ST5-05, ST5-07: frames come from iframesPath (none for a custom script), and the container score passes with no recorded containers", () => {
    const gates = (element: Rec) =>
      stepPlayGates(evidence([{ order: 1, element }]), WORKFLOW, 1);
    expect(
      gates({ identificationType: "CSS", iframesPath: ["#outer"] }).find(
        (g) => g.id === "step-frames",
      )?.params,
    ).toMatchObject({ count: 1 });
    expect(
      gates({
        identificationType: "CUSTOM_SCRIPT",
        iframesPath: ["#outer"],
      }).some((g) => g.id === "step-frames"),
    ).toBe(false);
    expect(
      gates({ identificationType: "CSS" }).find(
        (g) => g.id === "step-element-conditions",
      ),
    ).toMatchObject({
      status: "pass",
      ruleId: "ST5-07",
      reason: "stepContainersNone",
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
