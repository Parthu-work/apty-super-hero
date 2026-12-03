import { describe, expect, it } from "vitest";
import { launchGroup5x, permalinkIn } from "./launch-5x.js";
import { withWorkflowSymptom } from "./router.js";
import type { ClientEvidence } from "./types.js";

const SRC = "0c000000-0000-7000-8000-000000000001";
const WORKFLOW = { id: "wf-1", sourceId: SRC, enableAutoPilot: false };
const NONE: ClientEvidence = {
  connection: { ok: true },
  observedNames: [],
  files: {},
};

describe("permalinkIn", () => {
  it("reads aptyref as the player does: any key case, nested queries, step and autopilot", () => {
    expect(
      permalinkIn(
        `open https://crm.example.com/leads?AptyRef=WF:${SRC}:step-9&autopilot=true now`,
      ),
    ).toEqual({
      type: "WF",
      sourceId: SRC,
      stepId: "step-9",
      autopilot: true,
    });
    const nested = encodeURIComponent(`/home?aptyref=WF:${SRC}`);
    expect(
      permalinkIn(`https://sso.example.com/login?next=${nested}`),
    ).toMatchObject({
      type: "WF",
      sourceId: SRC,
      autopilot: false,
    });
    expect(permalinkIn("https://crm.example.com/leads?tab=2")).toBeUndefined();
    expect(permalinkIn("no link here")).toBeUndefined();
  });
});

describe("launchGroup5x", () => {
  const link = (over = {}) => ({
    type: "WF",
    sourceId: SRC,
    autopilot: false,
    ...over,
  });

  it("opens the named workflow whatever its rules, and says when autopilot is off", () => {
    const opens = launchGroup5x(NONE, WORKFLOW, "W", link());
    expect(opens.causes).toEqual([]);
    expect(opens.gates[0]).toMatchObject({
      id: "permalink",
      status: "pass",
      reason: "permalinkOpens",
    });
    expect(
      launchGroup5x(NONE, WORKFLOW, "W", link({ autopilot: true })).gates[0]
        ?.reason,
    ).toBe("permalinkAutopilotOff");
  });

  it("C-14: a workflow with autopilot on starts it only from its link; the widget has no autopilot button", () => {
    const on = { ...WORKFLOW, enableAutoPilot: true };
    expect(
      launchGroup5x(NONE, on, "W").gates.find((g) => g.ruleId === "LC5-C-14"),
    ).toMatchObject({ status: "info", reason: "autopilotLinkOnly" });
    expect(
      launchGroup5x(NONE, WORKFLOW, "W").gates.some(
        (g) => g.ruleId === "LC5-C-14",
      ),
    ).toBe(false);
  });

  it("C-15: a link the player parses opens the workflow (LC5-02)", () => {
    const parsed = permalinkIn(
      `https://sso.example.com/login?next=${encodeURIComponent(`/home?APTYREF=WF:${SRC}`)}`,
    );
    expect(parsed).toBeDefined();
    expect(launchGroup5x(NONE, WORKFLOW, "W", parsed).gates[0]).toMatchObject({
      ruleId: "LC5-02",
      status: "pass",
    });
  });

  it("names a link to another workflow, or not to a workflow, as the cause", () => {
    expect(
      launchGroup5x(NONE, WORKFLOW, "W", link({ sourceId: "other" })).causes,
    ).toMatchObject([{ ruleId: "LC5-02" }]);
    expect(
      launchGroup5x(NONE, WORKFLOW, "W", link({ type: "KC" })).causes,
    ).toMatchObject([{ ruleId: "LC5-02", params: { variant: "notWorkflow" } }]);
  });

  it("lists the launchers that open it, and always notes which paths check its rules", () => {
    const evidence: ClientEvidence = {
      ...NONE,
      files: {
        "launcher.json": {
          name: "launcher.json",
          status: "ok",
          json: [
            {
              name: "Help star",
              launcherAction: { launcherType: "WORKFLOW_STEP", toolId: SRC },
            },
            {
              name: "Video",
              launcherAction: { launcherType: "VIDEO", toolId: SRC },
            },
          ],
        },
      },
    };
    const group = launchGroup5x(evidence, WORKFLOW, "W");
    expect(group.gates.map((g) => [g.id, g.reason])).toEqual([
      ["launcher", "launchersTarget"],
      ["launch-gate", "launchGate"],
    ]);
    expect(group.gates[0]?.detail).toMatch(
      /1 launcher\(s\) open "W": Help star/,
    );
  });
});

describe("withWorkflowSymptom and a pasted link", () => {
  it("checks the workflow the link names, as one that does not open", () => {
    expect(
      withWorkflowSymptom(
        { packId: "content-not-visible", kind: "workflow" },
        `this workflow link does nothing: https://crm.example.com/?aptyref=WF:${SRC}`,
      ),
    ).toMatchObject({
      symptom: "S-LAUNCH",
      query: SRC,
      permalink: { sourceId: SRC },
    });
  });
});
